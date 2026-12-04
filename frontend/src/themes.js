export const themes = {
  DEFAULT: { name: 'Mặc định', palette: 'GARDEN', art: 'rabbit' },
  TET: { name: 'Tết', palette: 'TET', art: 'tet' },
  MID_AUTUMN: { name: 'Trung Thu', palette: 'MOON', art: 'mid-autumn' },
  HALLOWEEN: { name: 'Halloween dễ thương', palette: 'PUMPKIN', art: 'halloween' },
  CHRISTMAS: { name: 'Giáng sinh', palette: 'CHRISTMAS', art: 'christmas' },
}

export const palettes = {
  SKY: 'Xanh biển', BLOSSOM: 'Tím oải hương', MINT: 'Xanh bạc hà', HONEY: 'Vàng ấm',
}

export const themeArt = theme => '/art/' + (themes[theme] ?? themes.DEFAULT).art + '.svg'
