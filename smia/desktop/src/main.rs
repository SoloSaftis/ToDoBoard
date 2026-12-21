//! Smia's desktop window. It shows the page the board server serves at /app, so the desktop app and
//! the browser always have the same dashboard. If no server runs yet, it starts one and stops it again.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{env, io::{Read, Write}, net::{SocketAddr, TcpStream}, path::{Path, PathBuf}, process::{Child, Command, Stdio}, time::{Duration, Instant}};
use tao::{dpi::LogicalSize, event::{Event, WindowEvent}, event_loop::{ControlFlow, EventLoopBuilder}, window::{ResizeDirection, WindowBuilder}};
use wry::{NewWindowResponse, WebViewBuilder};

/// Is Smia served on this port? Some other program there must not end up in our window.
fn ready(port: u16) -> bool {
    let ask = || -> std::io::Result<bool> {
        let mut s = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(400))?;
        s.set_read_timeout(Some(Duration::from_secs(2)))?;
        write!(s, "GET /app HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n")?;
        let mut text = Vec::new();
        s.take(65536).read_to_end(&mut text)?;
        let text = String::from_utf8_lossy(&text);
        Ok(text.starts_with("HTTP/1.1 200") && text.contains("<title>Smia</title>"))
    };
    ask().unwrap_or(false)
}

/// ToDoBoard's folder: SMIA_BOARD, the one this program was built in, or ~/Dev/ToDoBoard.
fn board() -> PathBuf {
    if let Some(p) = env::var_os("SMIA_BOARD") { return p.into(); }
    let here = env::current_exe().ok().and_then(|p| p.canonicalize().ok()).unwrap_or_default();
    // Windows writes the real path as \\\\?\\C:\\..., which Node does not take.
    let here = here.to_str().and_then(|t| t.strip_prefix(r"\\?\")).map(PathBuf::from).unwrap_or(here);
    if let Some(p) = here.ancestors().find(|p| p.join("server/server.mjs").is_file()) { return p.into(); }
    env::var_os("HOME").or_else(|| env::var_os("USERPROFILE")).map(PathBuf::from).unwrap_or_default().join("Dev/ToDoBoard")
}

/// The port in its projects.json ("port": 47615), which is also the usual one.
fn port_of(board: &Path) -> u16 {
    let file = env::var_os("TODO_REGISTRY").map(PathBuf::from).unwrap_or_else(|| board.join("projects.json"));
    let text = std::fs::read_to_string(file).unwrap_or_default();
    text.split_once("\"port\"").map(|(_, rest)| rest.trim_start_matches([' ', ':', '\t', '\r', '\n']).chars().take_while(char::is_ascii_digit).collect::<String>()).and_then(|n| n.parse().ok()).unwrap_or(47615)
}

fn start(board: &Path, port: u16) -> Result<Child, String> {
    let server = board.join("server/server.mjs");
    if !server.is_file() { return Err(format!("ToDoBoard was not found in {}. Set SMIA_BOARD to its folder.", board.display())); }
    let mut node = Command::new("node");
    node.arg(&server).arg("--with-parent").current_dir(board).stdin(Stdio::piped()).env("TODO_PORT", port.to_string());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; node.creation_flags(0x0800_0000); } // no console window
    let mut child = node.spawn().map_err(|e| format!("Node could not start: {e}"))?;
    let until = Instant::now() + Duration::from_secs(10);
    while Instant::now() < until {
        if ready(port) { return Ok(child); }
        if let Ok(Some(status)) = child.try_wait() { return Err(format!("The board server stopped at once ({status}). Perhaps an older ToDoBoard is running on port {port}.")); }
        std::thread::sleep(Duration::from_millis(100));
    }
    let _ = child.kill();
    let _ = child.wait();
    Err("The board server did not answer within 10 seconds.".into())
}

/// Only plain web links, and only through the system's own browser.
fn open_outside(url: &str) {
    if !(url.starts_with("https://") || url.starts_with("http://")) { return; }
    #[cfg(target_os = "linux")]
    let program = "xdg-open";
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(target_os = "windows")]
    let program = "explorer";
    if let Ok(mut child) = Command::new(program).arg(url).spawn() { std::thread::spawn(move || child.wait()); }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let board = board();
    let port: u16 = env::var("SMIA_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or_else(|| port_of(&board));
    let (mut server, problem) = if ready(port) { (None, None) } else { match start(&board, port) { Ok(c) => (Some(c), None), Err(e) => (None, Some(e)) } };

    let events = EventLoopBuilder::<String>::with_user_event().build();
    let proxy = events.create_proxy();
    let window = WindowBuilder::new().with_title("Smia").with_inner_size(LogicalSize::new(1440.0, 900.0)).with_min_inner_size(LogicalSize::new(620.0, 460.0)).with_decorations(problem.is_some()).build(&events)?;

    let origin = format!("http://127.0.0.1:{port}/");
    let inside = origin.clone();
    let builder = WebViewBuilder::new()
        // The window shows our own server and nothing else; other links open in the browser.
        .with_navigation_handler(move |url| { let ours = url.starts_with(&inside) || url == "about:blank"; if !ours { open_outside(&url); } ours })
        .with_new_window_req_handler(|url, _| { open_outside(&url); NewWindowResponse::Deny })
        .with_ipc_handler(move |request| { let _ = proxy.send_event(request.body().clone()); });
    let builder = match &problem {
        Some(text) => builder.with_html(format!("<meta charset=utf-8><body style='font:16px system-ui;padding:3em'><h1>Smia could not open the board</h1><p>{}</p>", text.replace('&', "&amp;").replace('<', "&lt;"))),
        None => builder.with_url(format!("{origin}app")),
    };
    #[cfg(target_os = "linux")]
    let _view = { use tao::platform::unix::WindowExtUnix; use wry::WebViewBuilderExtUnix; builder.build_gtk(window.default_vbox().ok_or("no window content")?)? };
    #[cfg(not(target_os = "linux"))]
    let _view = builder.build(&window)?;

    events.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::UserEvent(m) => match m.as_str() {
                "drag" => { let _ = window.drag_window(); }
                "minimize" => window.set_minimized(true),
                "maximize" => window.set_maximized(!window.is_maximized()),
                "close" => *flow = ControlFlow::Exit,
                "resize-n" => { let _ = window.drag_resize_window(ResizeDirection::North); }
                "resize-s" => { let _ = window.drag_resize_window(ResizeDirection::South); }
                "resize-e" => { let _ = window.drag_resize_window(ResizeDirection::East); }
                "resize-w" => { let _ = window.drag_resize_window(ResizeDirection::West); }
                "resize-se" => { let _ = window.drag_resize_window(ResizeDirection::SouthEast); }
                _ => {}
            },
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => *flow = ControlFlow::Exit,
            Event::LoopDestroyed => if let Some(mut child) = server.take() {
                // The server ends with our side of its input, after saving chats and closing tools; then make sure.
                drop(child.stdin.take());
                for _ in 0..60 { if matches!(child.try_wait(), Ok(Some(_))) { return; } std::thread::sleep(Duration::from_millis(100)); }
                let _ = child.kill();
                let _ = child.wait();
            },
            _ => {}
        }
    });
}
