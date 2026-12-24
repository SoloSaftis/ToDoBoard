// Every colour theme of Smia and of the board, each in light and in dark. This is the only file to change for a new one:
// add a line pair with a short id. tests/palettes.test.mjs then checks that everything in it can be read.
//   bg      the window              fg     words                    act     a main button
//   side    panels and the top bar  muted  quiet words              on-act  the words on it
//   card    cards and fields        on     the accent, for words    warn    needs you
//   line    thin lines              on-bg  behind what is chosen    bad     went wrong
// `about` says it in a few words; `need` is the least contrast of words (4.5 when it is left out).
globalThis.smiaPalettes = {
  order: 'bg side card line fg muted on on-bg act on-act warn bad',
  themes: {
    green: { name: 'Forest', about: 'Calm forest green',
      light: '#f7f7f2 #eff1eb #fffefa #d8dfd6 #1d302a #56655e #076647 #dcefe4 #096b49 #ffffff #9a4a00 #b3263a',
      dark: '#17211e #1c2622 #202c28 #394c42 #f5f5e9 #b4c3bb #85e3b4 #234c3b #096b49 #ffffff #ffb45c #ff8593' },
    fjord: { name: 'Fjord', about: 'Cool, clear blue',
      light: '#edf3fa #dfe9f5 #ffffff #c4d4e7 #10243c #4a5f7a #0a559f #cfe3fa #0b5cad #ffffff #8a4700 #b01f3a',
      dark: '#0c1729 #101e35 #172943 #2d4668 #e9f2fd #a3b8d4 #7fc4ff #1c4068 #7fc4ff #06203a #ffbd66 #ff8f9c' },
    violet: { name: 'Violet', about: 'Soft lavender and plum',
      light: '#f5f1fc #eae2f8 #fffdff #d6c8ec #2b1c46 #655681 #6930c3 #e4d6fb #6930c3 #ffffff #8c4600 #b01c42',
      dark: '#18101f #20162a #2b1f38 #4a3860 #f5edfd #bfaed4 #cfabff #48306b #b98af8 #1d0b33 #ffbf70 #ff8c98' },
    forge: { name: 'Forge', about: 'Embers on warm paper',
      light: '#fbf2e3 #f3e4cc #fffaf0 #dfc8a4 #35210f #6b543b #963f00 #fadcb6 #a84700 #ffffff #6d5300 #b0162c',
      dark: '#19110d #221813 #2e211a #553f30 #fdf0de #ceb59c #ffa24a #55331a #ff9a3d #2b1200 #f5d94f #ff8b84' },
    rose: { name: 'Rose', about: 'Dusty pink and wine',
      light: '#fcf0f3 #f6dfe6 #fffbfc #e8c4d0 #3c1624 #77505f #a8265a #fad3e0 #b32a62 #ffffff #855000 #a82400',
      dark: '#211218 #2b1820 #38212b #613c4b #feeff3 #d6b0bd #ff9ebf #613045 #f27ba5 #33071a #ffc864 #ff9277' },
    grey: { name: 'Quiet grey', about: 'Graphite, almost no colour',
      light: '#ebecee #e0e2e5 #f9f9fa #c6c9ce #25282d #565b63 #3b5068 #d3dae3 #43566c #ffffff #814800 #a8243a',
      dark: '#222326 #292b2e #313337 #4b4f55 #e8e9eb #b3b7bd #b9cadd #3a4552 #b9cadd #1b232c #eebb7a #f59aa2' },
    black: { name: 'True black', about: 'Pure black for OLED screens',
      light: '#ffffff #f5f6f6 #ffffff #d2d6d8 #000000 #54595d #00636f #d3f1f4 #101314 #ffffff #8f4600 #b01733',
      dark: '#000000 #000000 #0c0d0e #2c3033 #f3f5f6 #9da5ab #45dfee #07363d #45dfee #00191d #ffb14f #ff808e' },
    contrast: { name: 'High contrast', about: 'The strongest words and lines', need: 7,
      light: '#ffffff #ffffff #ffffff #595959 #000000 #333333 #0031a8 #dbe6ff #0031a8 #ffffff #663300 #8c0019',
      dark: '#000000 #000000 #000000 #a3a3a3 #ffffff #dedede #ffe200 #2b2600 #ffe200 #000000 #ffb066 #ff9fa8' },
  },
};
