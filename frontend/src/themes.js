export const themes = {
  DEFAULT: { name: 'Mặc định', palette: 'GARDEN', art: 'classroom-theme', room: 'default' },
  TET: { name: 'Tết', palette: 'TET', art: 'tet', room: 'tet' },
  MID_AUTUMN: { name: 'Trung Thu', palette: 'MOON', art: 'mid-autumn', room: 'mid-autumn' },
  HALLOWEEN: { name: 'Halloween dễ thương', palette: 'PUMPKIN', art: 'halloween', room: 'halloween' },
  CHRISTMAS: { name: 'Giáng sinh', palette: 'CHRISTMAS', art: 'christmas', room: 'christmas' },
}

export const palettes = {
  SKY: 'Xanh biển', BLOSSOM: 'Tím oải hương', MINT: 'Xanh bạc hà', HONEY: 'Vàng ấm',
}

export const themeArt = theme => '/art/' + (themes[theme] ?? themes.DEFAULT).art + '.svg'
