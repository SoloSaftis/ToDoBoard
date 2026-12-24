import net from 'node:net';

/// A port nobody uses now, so two test runs at once (yours and an AI's) never meet. It is below the numbers the system
/// itself gives out, or another test that asks for any port could be given this one before it is taken into use.
export const freePort = async () => {
  for (let n = 0; n < 200; n++) {
    const port = 20000 + Math.floor(Math.random() * 12000), s = net.createServer();
    if (await new Promise((done) => { s.once('error', () => done(false)); s.listen(port, '127.0.0.1', () => s.close(() => done(true))); })) return port;
  }
  throw new Error('no free port');
};
