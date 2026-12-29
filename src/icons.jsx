const HEART = [
  '01100110',
  '11111111',
  '11111111',
  '11111111',
  '01111110',
  '00111100',
  '00011000',
]

function PixelHeart({ x, color }) {
  const rects = []
  HEART.forEach((row, y) => {
    ;[...row].forEach((cell, col) => {
      if (cell === '1') {
        rects.push(
          <rect key={`${x}-${col}-${y}`} x={x + col * 2} y={y * 2} width="2" height="2" fill={color} />,
        )
      }
    })
  })
  return rects
}

export function PixelHearts() {
  const colors = ['#b48cff', '#fff7fb', '#ff7eaf']
  return (
    <svg className="pixel-hearts" width="78" height="16" viewBox="0 0 78 16" aria-hidden="true">
      {colors.map((color, index) => (
        <PixelHeart key={color} x={index * 26} color={color} />
      ))}
    </svg>
  )
}

const PLATE_ART = [
  '................................................',
  '.........y..........................uuuuuuuu....',
  '........ywy.................uuuuuuuuhhhhhhbu....',
  '.........y...........uuuuuuuhhhhhhhhooooobbbu...',
  '.............uuuuuuuuhhhhhhhoooooooosddddobbvu..',
  '....uuuuuuuuuhhhhhhhhooooooollllllllsddlmdobvu..',
  '....uhhhhhhhhoooooooolllllllmmmmmmmmsddkoddovu..',
  '...ubbbbooooowwllllllmmmmmmmmmmmmmmmsddddddovu..',
  '..uhbbbolllwwwwmmmmmmmmmmmeeeeeemmmmsddddddovu..',
  '..uhbbolwlmwwwwmmeeeeeemmeppppppemmmsddddddovu..',
  '..uhbolmkomwwwwmeppppppeeptttttpemmsdddlmddovu..',
  '..uhbolmmmmwwwwmeptttttpepppppppemmsdddkoddovu..',
  '..uhbolmmmmwwwmmepppppppeptttttpemmsdddddddovu..',
  '..uhbolmmmmwwwmmeptttttpepppppppemmsdddddddovu..',
  '..uhbolmwlmwwwmmepppppppeptttttpemmsdddddddovu..',
  '..uhbolmkomwwwmmeptttttpepppppppemmsdddlmddovu..',
  '..uhbolmmmmwwwmmepppppppepeeeeeeeesddddkoddovu..',
  '..uhbolmmmmwwmmeeeeeeeepeecccccccesdddddddobvu..',
  '..uhbolmmmmwwmmeccccccceeeeeeeeeemsddddddobbvu..',
  '..uhbolmwlmwwmmmeeeeeeeeemmmsssssssdooooobbbu...',
  '..uhbolmkomwwmmmmmmmmsssssssoooooooovvvvvvvu....',
  '..uhbbolmmmwwssssssssooooooovvvvvvvvuuuuuuuu....',
  '..uhbbbossswsoooooooovvvvvvvuuuuuuuu...y...y....',
  '...ubbbbooooovvvvvvvvuuuuuuu..........ywy.......',
  '....ubbvvvvvvuuuuuuuu..................y........',
  '....uuuuuuuuu...................................',
  '................................................',
]

export function BrandBook() {
  // Crisp pixel-art slanted Naruto headband (#c78b9d cloth + metallic grey plate + open book + sparkles)
  const rects = []
  const palette = {
    // Headband cloth (#c78b9d base)
    u: '#6e4252',
    v: '#a46a7d',
    b: '#c78b9d',
    h: '#dfa6b7',
    // Metallic grey plate & rivets
    o: '#444752',
    d: '#9398a6',
    s: '#aeb3c0',
    m: '#c8ccd6',
    l: '#e2e5ee',
    w: '#f7f8fc',
    k: '#646875',
    // Open book emblem
    e: '#2f323d',
    p: '#ffffff',
    t: '#7d8394',
    c: '#a4a9b8',
    // Soft golden-pastel sparkle glints
    y: '#f7d27a',
  }

  PLATE_ART.forEach((row, y) => {
    ;[...row].forEach((ch, x) => {
      const fill = palette[ch]
      if (fill) {
        rects.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={fill} />)
      }
    })
  })

  return (
    <svg
      className="brand-book"
      width="144"
      height="81"
      viewBox={`0 0 ${PLATE_ART[0].length} ${PLATE_ART.length}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rects}
    </svg>
  )
}

const tones = {
  pink: ['#fff6fb', '#f7c6d8', '#e8acc4', '#c97b9d'],
  berry: ['#fff0f5', '#f3a8c4', '#e08aaa', '#a85b7c'],
  rosewood: ['#fcf4f6', '#e7c4cb', '#d49ba6', '#995f6b'],
  red: ['#fff2f4', '#f4a3ad', '#d95b6a', '#9e2e3d'],
  orange: ['#fff6ee', '#f9cca4', '#f09a56', '#b86425'],
  peach: ['#fff7f2', '#fbd9c7', '#f5bfa3', '#c78362'],
  cream: ['#fffaf2', '#ffe3b8', '#f3c98a', '#c9924e'],
  yellow: ['#fffdf0', '#f8e69b', '#f2d45c', '#b89422'],
  butter: ['#fffdf0', '#fbf0bf', '#f6e59d', '#bda556'],
  sage: ['#f5faf4', '#d5e4d2', '#b8cfb4', '#72916d'],
  green: ['#f2fbf5', '#b3e0c0', '#6eb884', '#3d7d52'],
  mint: ['#f3fff9', '#c8f2df', '#96dcc0', '#5ca689'],
  sky: ['#f2f9ff', '#c9e6ff', '#9ccbf4', '#5d8fc2'],
  blue: ['#f0f6ff', '#b4cef5', '#6c9be0', '#3d66a8'],
  periwinkle: ['#f6f7ff', '#dfe3fa', '#ced4f2', '#7e89c4'],
  purple: ['#fbf7ff', '#e6d2f6', '#c9a6e2', '#8d6aaa'],
  lilac: ['#fbf7ff', '#e6d2f6', '#c9a6e2', '#8d6aaa'],
  tan: ['#fcf8f2', '#ebd9be', '#d9bd96', '#9e7f58'],
  brown: ['#fbf5f0', '#d4b39c', '#9c6f52', '#63412c'],
  white: ['#ffffff', '#cfd0dc', '#f4f2f6', '#a6a4b3'],
  charcoal: ['#f4f5f8', '#c6cad6', '#9ba0b2', '#5b6073'],
  black: ['#eae7f0', '#9a95a6', '#2e2a35', '#141218'],
}

export function PixelBook({ tone = 'pink' }) {
  const [page, light, cover, edge] = tones[tone] ?? tones.pink
  return (
    <svg className="pixel-book" viewBox="0 0 64 80" aria-hidden="true">
      <rect x="10" y="6" width="44" height="66" fill={edge} />
      <rect x="14" y="10" width="36" height="58" fill={cover} />
      <rect x="18" y="16" width="28" height="34" fill={page} />
      <rect x="22" y="22" width="16" height="3" fill={light} />
      <rect x="22" y="28" width="20" height="3" fill={light} />
      <rect x="22" y="34" width="12" height="3" fill={light} />
      <rect x="30" y="52" width="8" height="10" fill="#fff7fb" />
      <rect x="40" y="10" width="6" height="18" fill="#e8acc4" />
      <rect x="40" y="26" width="6" height="4" fill={edge} />
    </svg>
  )
}

function Sprite({ art, palette, className, width = 18, height = 18 }) {
  const cell = 2
  const rects = []
  art.forEach((row, y) => {
    ;[...row].forEach((ch, x) => {
      const fill = palette[ch]
      if (fill) {
        rects.push(
          <rect
            key={`${x}-${y}`}
            x={x * cell}
            y={y * cell}
            width={cell}
            height={cell}
            fill={fill}
          />,
        )
      }
    })
  })
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox={`0 0 ${art[0].length * cell} ${art.length * cell}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rects}
    </svg>
  )
}

const MOON_ART = [
  '................',
  '.....oooo.......',
  '...ooHHPPo..y...',
  '..oHHPPPo..yWy..',
  '.oHHPPPo....y...',
  '.oHPPPo.........',
  '.oPPPo.....W....',
  '.oPPPo..........',
  '.oPPPo......y...',
  '.oPPSSo.........',
  '.oPPSSSo...oo...',
  '..oPPSSSSooPo...',
  '...oPPSSSSPo....',
  '....ooSSSSo.....',
  '......oooo......',
  '................',
]

const SUN_ART = [
  '......ooo......',
  '......oYo......',
  '..oo..oYo..oo..',
  '..oYo..o..oYo..',
  '...o.ooooo.o...',
  '....oHHYYYo....',
  'ooo.oHYYYYo.ooo',
  'oYo.oYYYYGo.oYo',
  'ooo.oYYGGGo.ooo',
  '....oYYGGGo....',
  '...o.ooooo.o...',
  '..oGo..o..oGo..',
  '..oo..oGo..oo..',
  '......oGo......',
  '......ooo......',
]

export function PixelMoon() {
  return (
    <Sprite
      art={MOON_ART}
      palette={{
        o: '#64468a',
        H: '#efe4ff',
        P: '#c9a6f5',
        S: '#9a73d0',
        y: '#ffe066',
        W: '#fff9db',
      }}
      className="theme-icon"
      width={20}
      height={20}
    />
  )
}

export function PixelSun() {
  return (
    <Sprite
      art={SUN_ART}
      palette={{
        o: '#a8652e',
        H: '#fff8c9',
        Y: '#ffe066',
        G: '#f5b041',
      }}
      className="theme-icon"
      width={20}
      height={20}
    />
  )
}

const GEAR_ART = [
  '......oooo......',
  '......oHHo......',
  '..oo.ooHPoo.oo..',
  '.oHHooHHPPooPPo.',
  '.oHPPPHPPPPPPSo.',
  '..oHPPooooPPSo..',
  'oooHPooLLooPPooo',
  'oHPPPoLWWLoPPSSo',
  'oPPPSoWWWWoPPSSo',
  'oooPSooWWooSSooo',
  '..oPSSooooSSSo..',
  '.oPPSSPPPSSSSSo.',
  '.oPSooSSSSooSSo.',
  '..oo.ooSSoo.oo..',
  '......oSSo......',
  '......oooo......',
]

export function PixelGear() {
  return (
    <Sprite
      art={GEAR_ART}
      palette={{
        o: '#9b577c',
        H: '#fff0f7',
        P: '#f7b2d1',
        S: '#df8bb2',
        L: '#e6d5f8',
        W: '#fff7fb',
      }}
      className="settings-icon"
      width={16}
      height={16}
    />
  )
}

const SYNC_ART = [
  '................',
  '.....oooooo..o..',
  '...ooHHPPPo.oPo.',
  '..oHHPPPPPooPPo.',
  '.oHPo..oooPPPPo.',
  '.oPo....oPPPPPo.',
  '.oPo....ooooooo.',
  '..oo............',
  '............oo..',
  '.ooooooo....oPo.',
  '.oSSSSSo....oPo.',
  '.oSSSSooo..oPSo.',
  '.oSSooSSSSSSSo..',
  '.oSo.oSSSSSoo...',
  '..o..oooooo.....',
  '................',
]

export function PixelSync({ className = 'sync-icon' }) {
  return (
    <Sprite
      art={SYNC_ART}
      palette={{
        o: '#9b577c',
        H: '#fff0f7',
        P: '#f7b2d1',
        S: '#df8bb2',
      }}
      className={`${className} sync-arrows-icon`.trim()}
      width={16}
      height={16}
    />
  )
}

const CHECK_ART = [
  '................',
  '................',
  '............oo..',
  '...........oHGo.',
  '..........oHGGo.',
  '.........oHGGo..',
  '..oo....oHGGo...',
  '.oHGo..oHGGo....',
  '.oHGGo.oGGo.....',
  '..oHGGoGGo......',
  '...oHGGGo.......',
  '....oGGo........',
  '.....oo.........',
  '................',
  '................',
  '................',
]

export function PixelCheck({ className = 'sync-icon' }) {
  return (
    <Sprite
      art={CHECK_ART}
      palette={{
        o: '#226640',
        H: '#d4fae3',
        G: '#4fc482',
      }}
      className={className}
      width={16}
      height={16}
    />
  )
}

const ALERT_ART = [
  '................',
  '......oooo......',
  '.....oHRRRo.....',
  '.....oHRRRo.....',
  '.....oHRRRo.....',
  '.....oHRRRo.....',
  '.....oHRRRo.....',
  '......oRRo......',
  '......oRRo......',
  '......oooo......',
  '................',
  '......oooo......',
  '.....oHRRRo.....',
  '.....oRRRRo.....',
  '......oooo......',
  '................',
]

export function PixelAlert({ className = 'sync-icon' }) {
  return (
    <Sprite
      art={ALERT_ART}
      palette={{
        o: '#8f2240',
        H: '#ffd6e2',
        R: '#e85b7e',
      }}
      className={className}
      width={16}
      height={16}
    />
  )
}

const NOTEBOOK_ART = [
  '................',
  '...ooooooooooo..',
  '..oLoHHHHHHHHPo.',
  '.oLoHPPPPPPPPPo.',
  '..ooHPWWWWWWPPo.',
  '..oLHPWllllWPPo.',
  '.oLoHPWWWWWWPPo.',
  '..ooHPWllllWPPo.',
  '..oLHPWWWWWWPPo.',
  '.oLoHPPPPPPPPPo.',
  '..ooHPPPPPPPSSo.',
  '..oLHPPPPPPPSSo.',
  '.oLoHPSSSSSSSWo.',
  '..ooHooooooooWo.',
  '...ooWWWWoBBoWo.',
  '.....ooooBMMoo..',
]

export function PixelNotebook() {
  return (
    <Sprite
      art={NOTEBOOK_ART}
      palette={{
        o: '#8a4c6a',
        L: '#d9cdf0',
        H: '#ffd9ea',
        P: '#f7b2d1',
        S: '#de8bb0',
        W: '#fff9fc',
        l: '#c97b9d',
        B: '#b48cff',
        M: '#d9c2ff',
      }}
      className="tool-icon"
      width={20}
      height={20}
    />
  )
}

const HIGHLIGHTER_ART = [
  '................',
  '..........ooo...',
  '.........oCCCo..',
  '........oCCoCCo.',
  '.......oHHPoCCo.',
  '......oHHPPPoCo.',
  '.....oHHPPPSSo..',
  '....oHHPPPSSo...',
  '...oHHPPPSSo....',
  '..oCCPPPSSo.....',
  '.oWWCCCSSo......',
  '.oWYYCCoo.......',
  '.oYYYoo.........',
  '.ooYooooYYYYYYo.',
  '..oooooYLLLLLYo.',
  '.......ooooooo..',
]

export function PixelHighlighter() {
  return (
    <Sprite
      art={HIGHLIGHTER_ART}
      palette={{
        o: '#8a4c6a',
        C: '#c97b9d',
        H: '#fff0f7',
        P: '#f7b2d1',
        S: '#dc88ad',
        W: '#fff9fc',
        Y: '#ffe066',
        L: '#fff5b8',
      }}
      className="tool-icon"
      width={20}
      height={20}
    />
  )
}

const BOOKMARK_ART = [
  '................',
  '....oooooooo....',
  '...oHHHHHHHHo...',
  '...oHPPPPPPPo...',
  '...oHPPWWPPPo...',
  '...oHPWWWWPPo...',
  '...oHPPWWPPPo...',
  '...oHPPPPPPPo...',
  '...oHPPPPPPSo...',
  '...oHPPPPPSSo...',
  '...oHPPooSSSo...',
  '...oHPo..oSSo...',
  '...oPo....oSo...',
  '...oo......oo...',
  '................',
  '................',
]

export function PixelBookmark({ active = false }) {
  return (
    <Sprite
      art={BOOKMARK_ART}
      palette={
        active
          ? {
              o: '#8a355c',
              H: '#ffbad6',
              P: '#ff6ea8',
              S: '#d6457f',
              W: '#fff7fb',
            }
          : {
              o: '#8a4c6a',
              H: '#ffd9ea',
              P: '#f7b2d1',
              S: '#de8bb0',
              W: '#fff9fc',
            }
      }
      className="tool-icon"
      width={20}
      height={20}
    />
  )
}

export function PixelPencil() {
  return (
    <svg className="ctx-icon" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <rect x="6" y="1" width="3" height="2" fill="#d989aa" />
      <rect x="5" y="3" width="4" height="7" fill="#f3a8c4" />
      <rect x="6" y="10" width="3" height="2" fill="#e8c9a0" />
      <rect x="6" y="12" width="2" height="2" fill="#5a3a4a" />
    </svg>
  )
}

export function PixelArrow() {
  return (
    <svg className="ctx-icon" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <rect x="1" y="6" width="8" height="2" fill="#d989aa" />
      <rect x="9" y="3" width="1" height="8" fill="#d989aa" />
      <rect x="10" y="4" width="1" height="6" fill="#d989aa" />
      <rect x="11" y="5" width="1" height="4" fill="#d989aa" />
      <rect x="12" y="6" width="1" height="2" fill="#d989aa" />
    </svg>
  )
}

export function PixelBin() {
  return (
    <svg className="ctx-icon" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <rect x="6" y="1" width="2" height="1" fill="#8d6aaa" />
      <rect x="3" y="2" width="8" height="2" fill="#c97b9d" />
      <rect x="4" y="4" width="6" height="9" fill="#f3a8c4" />
      <rect x="5" y="4" width="1" height="9" fill="#d989aa" />
      <rect x="8" y="4" width="1" height="9" fill="#d989aa" />
    </svg>
  )
}

export function PixelNewPage() {
  return (
    <svg
      className="ctx-icon epube-px-icon"
      width="14"
      height="14"
      viewBox="0 0 14 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="2" y="1" width="7" height="12" fill="var(--window)" />
      <rect x="2" y="1" width="7" height="1" fill="var(--edge)" />
      <rect x="2" y="12" width="8" height="1" fill="var(--edge)" />
      <rect x="2" y="1" width="1" height="12" fill="var(--edge)" />
      <rect x="9" y="3" width="1" height="10" fill="var(--edge)" />
      <rect x="8" y="2" width="1" height="1" fill="var(--edge)" />
      <rect x="4" y="4" width="4" height="1" fill="var(--pink)" />
      <rect x="4" y="6" width="4" height="1" fill="var(--pink)" />
      <rect x="9" y="8" width="4" height="2" fill="var(--ink)" />
      <rect x="10" y="7" width="2" height="4" fill="var(--ink)" />
    </svg>
  )
}

export function PixelMovePage() {
  return (
    <svg
      className="ctx-icon epube-px-icon"
      width="14"
      height="14"
      viewBox="0 0 14 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="1" y="2" width="6" height="10" fill="var(--soft)" />
      <rect x="1" y="2" width="6" height="1" fill="var(--edge)" />
      <rect x="1" y="11" width="6" height="1" fill="var(--edge)" />
      <rect x="1" y="2" width="1" height="10" fill="var(--edge)" />
      <rect x="6" y="2" width="1" height="3" fill="var(--edge)" />
      <rect x="6" y="9" width="1" height="3" fill="var(--edge)" />
      <rect x="4" y="6" width="7" height="2" fill="var(--ink)" />
      <rect x="9" y="4" width="2" height="6" fill="var(--ink)" />
      <rect x="11" y="5" width="1" height="4" fill="var(--ink)" />
      <rect x="12" y="6" width="1" height="2" fill="var(--ink)" />
    </svg>
  )
}

export function PixelScissors() {
  return (
    <svg
      className="ctx-icon epube-px-icon"
      width="14"
      height="14"
      viewBox="0 0 14 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="1" y="2" width="4" height="4" fill="var(--pink)" />
      <rect x="2" y="3" width="2" height="2" fill="var(--window)" />
      <rect x="1" y="8" width="4" height="4" fill="var(--pink)" />
      <rect x="2" y="9" width="2" height="2" fill="var(--window)" />
      <rect x="5" y="5" width="2" height="4" fill="var(--edge)" />
      <rect x="7" y="4" width="2" height="2" fill="var(--ink)" />
      <rect x="9" y="3" width="2" height="2" fill="var(--ink)" />
      <rect x="11" y="2" width="2" height="2" fill="var(--ink)" />
      <rect x="7" y="8" width="2" height="2" fill="var(--ink)" />
      <rect x="9" y="9" width="2" height="2" fill="var(--ink)" />
      <rect x="11" y="10" width="2" height="2" fill="var(--ink)" />
    </svg>
  )
}

export function PixelPageLock() {
  return (
    <svg
      className="ctx-icon epube-px-icon"
      width="14"
      height="14"
      viewBox="0 0 14 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="2" y="1" width="10" height="12" fill="var(--window)" />
      <rect x="2" y="1" width="10" height="1" fill="var(--edge)" />
      <rect x="2" y="12" width="10" height="1" fill="var(--edge)" />
      <rect x="2" y="1" width="1" height="12" fill="var(--edge)" />
      <rect x="11" y="1" width="1" height="12" fill="var(--edge)" />
      <rect x="4" y="3" width="6" height="2" fill="var(--pink)" />
      <rect x="5" y="6" width="4" height="1" fill="var(--ink)" />
      <rect x="4" y="8" width="6" height="3" fill="var(--pink)" />
      <rect x="6" y="9" width="2" height="1" fill="var(--ink)" />
    </svg>
  )
}

export function PixelLink() {
  return (
    <svg
      className="ctx-icon epube-px-icon"
      width="14"
      height="14"
      viewBox="0 0 14 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="1" y="4" width="6" height="1" fill="var(--edge)" />
      <rect x="1" y="9" width="6" height="1" fill="var(--edge)" />
      <rect x="1" y="5" width="1" height="4" fill="var(--edge)" />
      <rect x="6" y="5" width="1" height="1" fill="var(--edge)" />
      <rect x="6" y="8" width="1" height="1" fill="var(--edge)" />
      <rect x="2" y="5" width="4" height="4" fill="var(--pink)" />
      <rect x="3" y="6" width="2" height="2" fill="var(--window)" />

      <rect x="7" y="4" width="6" height="1" fill="var(--edge)" />
      <rect x="7" y="9" width="6" height="1" fill="var(--edge)" />
      <rect x="12" y="5" width="1" height="4" fill="var(--edge)" />
      <rect x="7" y="5" width="1" height="1" fill="var(--edge)" />
      <rect x="7" y="8" width="1" height="1" fill="var(--edge)" />
      <rect x="8" y="5" width="4" height="4" fill="var(--pink)" />
      <rect x="9" y="6" width="2" height="2" fill="var(--window)" />

      <rect x="4" y="6" width="6" height="2" fill="var(--ink)" />
    </svg>
  )
}

const HOURGLASS_ART = [
  '.ooooooooooooo.',
  'oHHHHHHHHHHHPPo',
  'oPPPPPPPPPPPSSo',
  '.ooCoooooooCoo.',
  '..oCoGWWGGoCo..',
  '..oCoGWGGGoCo..',
  '..oCoGPPKGoCo..',
  '..oC.oPPPo.Co..',
  '..oC..oPo..Co..',
  '..oC..oPo..Co..',
  '..oC.oGPGo.Co..',
  '..oCoGGPGGoCo..',
  '..oCoGPPKGoCo..',
  '..oCoPPPKKoCo..',
  '.ooCoooooooCoo.',
  'oHHHHHHHHHHHPPo',
  'oPPPPPPPPPPPSSo',
  '.ooooooooooooo.',
]

export function PixelHourglass() {
  return (
    <Sprite
      art={HOURGLASS_ART}
      palette={{
        o: '#8a4c6a',
        H: '#ffd9ea',
        P: '#f7a4c8',
        S: '#c97b9d',
        C: '#e8acc4',
        G: '#f2e8fa',
        W: '#ffffff',
        K: '#e377a6',
      }}
      className="hourglass"
      width={18}
      height={22}
    />
  )
}

const SHARINGAN_ARTS = {
  normal: [
    '.....oooooo.....',
    '...ooRRRRRRoo...',
    '..oRWWBBBBBBBo..',
    '.oRWWBBBBBBBBBo.',
    '.oRBBBBBBBBBBBo.',
    'oRBBBBkkkkBBBBRo',
    'oRBBBkkkkkkBBBRo',
    'oRBBBkkkkkkBBBRo',
    'oRBBBkkkkkkBBBRo',
    'oRBBBkkkkkkBBBRo',
    'oRBBBBkkkkBBBBRo',
    '.oRBBBBBBBBBBBo.',
    '.oRBBBBBBBBBBBo.',
    '..oRBBBBBBBBBo..',
    '...ooRRRRRRoo...',
    '.....oooooo.....',
  ],
  one: [
    '.....oooooo.....',
    '...ooRRRRRRoo...',
    '..oRRWWrrrrRRo..',
    '.oRRWWrrrkkrrRo.',
    '.oRRrrrrrkkrrRo.',
    'oRRrrddddddrrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrrddddddrrRRo',
    '.oRRrrrrrrrrrRo.',
    '.oRRrrrrrrrrrRo.',
    '..oRRrrrrrrRRo..',
    '...ooRRRRRRoo...',
    '.....oooooo.....',
  ],
  two: [
    '.....oooooo.....',
    '...ooRRRRRRoo...',
    '..oRRWWrrrrRRo..',
    '.oRRWWrrrkkrrRo.',
    '.oRRrrrrrkkrrRo.',
    'oRRrrddddddrrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrrddddddrrRRo',
    '.oRRrrkkrrrrrRo.',
    '.oRRrrkkrrrrrRo.',
    '..oRRrrrrrrRRo..',
    '...ooRRRRRRoo...',
    '.....oooooo.....',
  ],
  three: [
    '.....oooooo.....',
    '...ooRRRRRRoo...',
    '..oRRWWrrrrRRo..',
    '.oRRWWrrkkrrrRo.',
    '.oRRrrrrkkrrrRo.',
    'oRRrrddddddrrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrdrrkkrrdrRRo',
    'oRRrrddddddrrRRo',
    '.oRRkrrrrrrkrRo.',
    '.oRRkkrrrrkkrRo.',
    '..oRRrrrrrrRRo..',
    '...ooRRRRRRoo...',
    '.....oooooo.....',
  ],
  ms: [
    '.....oooooo.....',
    '...ooRRRRRRoo...',
    '..oRRWWkrrrRRo..',
    '.oRRWWkkrrrrrRo.',
    '.oRRrkkrrkkrrRo.',
    'oRRrrkrrrrkrrRRo',
    'oRRrkkkWWkkkrRRo',
    'oRRkkrrkkrrkkRRo',
    'oRRkkrrkkrrkkRRo',
    'oRRrkkkrrkkkrRRo',
    'oRRrrkrrrrkrrRRo',
    '.oRRrrkkrrkkrRo.',
    '.oRRrrrrrkkrrRo.',
    '..oRRrrrkrrRRo..',
    '...ooRRRRRRoo...',
    '.....oooooo.....',
  ],
  ems: [
    '.....oooooo.....',
    '...ooRRRRRRoo...',
    '..oRRkWkkWrRRo..',
    '.oRRkkrrrrkkrRo.',
    '.oRkkrrrrrrkkRo.',
    'oRRkrkrrrrkrkRRo',
    'oRRkrrkRRkrrkRRo',
    'oRRkrrRkkRrrkRRo',
    'oRRkrrRkkRrrkRRo',
    'oRRkrrkRRkrrkRRo',
    'oRRkrkrrrrkrkRRo',
    '.oRkkrrrrrrkkRo.',
    '.oRRkkrrrrkkrRo.',
    '..oRRrrkkrrRRo..',
    '...ooRRRRRRoo...',
    '.....oooooo.....',
  ],
  rinnegan: [
    '.....oooooo.....',
    '...ooLLLLLLoo...',
    '..oLLWWllllLLo..',
    '.oLLWlooooolLLo.',
    '.oLLolLLLLloLLo.',
    'oLLolLooooLloLLo',
    'oLLolLoLLoLloLLo',
    'oLLolLoKKoLloLLo',
    'oLLolLoKKoLloLLo',
    'oLLolLoLLoLloLLo',
    'oLLolLooooLloLLo',
    '.oLLolLLLLloLLo.',
    '.oLLllooooolLLo.',
    '..oLLllllllLLo..',
    '...ooLLLLLLoo...',
    '.....oooooo.....',
  ],
}

export function PixelSharingan({ stage = 'normal', size = 32 }) {
  const art = SHARINGAN_ARTS[stage] ?? SHARINGAN_ARTS.normal
  const palette =
    stage === 'normal'
      ? {
          o: '#3c2530',
          R: '#6d4759',
          B: '#8a5d72',
          W: '#fff7fb',
          k: '#2a1820',
        }
      : stage === 'rinnegan'
        ? {
            o: '#564178',
            L: '#cbb7f0',
            l: '#dfd2f8',
            W: '#ffffff',
            K: '#3d2c59',
          }
        : {
            o: '#3b1520',
            R: '#b82a42',
            r: '#e2435c',
            d: '#8a1c2e',
            W: '#ffdce4',
            k: '#230b11',
          }

  return (
    <Sprite
      art={art}
      palette={palette}
      className="sharingan-icon"
      width={size}
      height={size}
    />
  )
}

export function PixelFullscreenIcon({ active = false }) {
  if (active) {
    return (
      <svg width="14" height="14" viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
        <rect x="4" y="2" width="8" height="2" fill="currentColor" />
        <rect x="10" y="4" width="2" height="6" fill="currentColor" />
        <rect x="9" y="8" width="1" height="2" fill="currentColor" />
        <rect x="4" y="4" width="2" height="1" fill="currentColor" />
        <rect x="2" y="5" width="8" height="2" fill="currentColor" />
        <rect x="2" y="7" width="2" height="5" fill="currentColor" />
        <rect x="8" y="7" width="2" height="5" fill="currentColor" />
        <rect x="2" y="10" width="8" height="2" fill="currentColor" />
      </svg>
    )
  }
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="2" y="2" width="10" height="3" fill="currentColor" />
      <rect x="2" y="5" width="2" height="7" fill="currentColor" />
      <rect x="10" y="5" width="2" height="7" fill="currentColor" />
      <rect x="2" y="10" width="10" height="2" fill="currentColor" />
    </svg>
  )
}

export const EMBLEM_GROUPS = [
  { id: 'all', label: 'All' },
  { id: 'shinobi', label: 'Villages & Shinobi' },
  { id: 'books', label: 'Books' },
  { id: 'medical', label: 'Medical' },
  { id: 'cute', label: 'Cute' },
  { id: 'faith', label: 'Christian / Faith' },
]

export const PIXEL_EMBLEMS = [
  { id: 'none', label: 'No Emblem', groups: [] },
  // Hidden Villages (headband metallic grey)
  { id: 'hidden-book', label: 'Hidden Book Village', groups: ['shinobi', 'books'] },
  { id: 'konoha', label: 'Hidden Leaf (Konoha)', groups: ['shinobi'] },
  { id: 'suna', label: 'Hidden Sand (Suna)', groups: ['shinobi'] },
  { id: 'kiri', label: 'Hidden Mist (Kiri)', groups: ['shinobi'] },
  { id: 'kumo', label: 'Hidden Cloud (Kumo)', groups: ['shinobi'] },
  { id: 'iwa', label: 'Hidden Stone (Iwa)', groups: ['shinobi'] },
  // Naruto Clans, Akatsuki, Dojutsu & Gear
  { id: 'narutomaki', label: 'Narutomaki', groups: ['shinobi'] },
  { id: 'akatsuki', label: 'Akatsuki Cloud', groups: ['shinobi'] },
  { id: 'uchiha', label: 'Uchiha Clan', groups: ['shinobi'] },
  { id: 'uzumaki', label: 'Uzumaki Clan', groups: ['shinobi'] },
  { id: 'sharingan', label: 'Sharingan', groups: ['shinobi'] },
  { id: 'ms-itachi', label: 'Itachi MS', groups: ['shinobi'] },
  { id: 'ms-sasuke', label: 'Sasuke MS', groups: ['shinobi'] },
  { id: 'ms-kakashi', label: 'Kakashi MS', groups: ['shinobi'] },
  { id: 'rinnegan', label: 'Rinnegan', groups: ['shinobi'] },
  { id: 'kunai', label: 'Kunai', groups: ['shinobi'] },
  // Colored Book Emblems (rainbow order, Pink first)
  { id: 'book', label: 'Pink Book', groups: ['books'] },
  { id: 'book-red', label: 'Red Book', groups: ['books'] },
  { id: 'book-orange', label: 'Orange Book', groups: ['books'] },
  { id: 'book-yellow', label: 'Yellow Book', groups: ['books'] },
  { id: 'book-green', label: 'Green Book', groups: ['books'] },
  { id: 'book-blue', label: 'Blue Book', groups: ['books'] },
  { id: 'book-purple', label: 'Purple Book', groups: ['books'] },
  { id: 'book-brown', label: 'Brown Book', groups: ['books'] },
  { id: 'book-white', label: 'White Book', groups: ['books'] },
  { id: 'book-black', label: 'Black Book', groups: ['books'] },
  // Medical & Anatomy Pixel Emblems
  { id: 'med-heart', label: 'Anatomical Heart', groups: ['medical'] },
  { id: 'med-brain', label: 'Brain', groups: ['medical'] },
  { id: 'med-lungs', label: 'Lungs', groups: ['medical'] },
  { id: 'med-stomach', label: 'Stomach', groups: ['medical'] },
  { id: 'med-kidney', label: 'Kidneys', groups: ['medical'] },
  { id: 'med-liver', label: 'Liver', groups: ['medical'] },
  { id: 'med-bone', label: 'Bone', groups: ['medical'] },
  { id: 'med-stethoscope', label: 'Stethoscope', groups: ['medical'] },
  { id: 'med-pills', label: 'Pills', groups: ['medical'] },
  { id: 'med-test-tube', label: 'Test Tubes', groups: ['medical'] },
  { id: 'med-syringe', label: 'Syringe', groups: ['medical'] },
  { id: 'med-bandage', label: 'Bandage', groups: ['medical'] },
  { id: 'med-cross', label: 'Medical Cross', groups: ['medical'] },
  { id: 'med-dna', label: 'DNA Helix', groups: ['medical'] },
  { id: 'med-microscope', label: 'Microscope', groups: ['medical'] },
  { id: 'med-ecg', label: 'Heartbeat (ECG)', groups: ['medical'] },
  // Cute & Aesthetic Pixel Emblems
  { id: 'sakura', label: 'Sakura Blossom', groups: ['cute'] },
  { id: 'heart', label: 'Pastel Heart', groups: ['cute'] },
  { id: 'bow', label: 'Ribbon Bow', groups: ['cute'] },
  { id: 'star', label: 'Golden Star', groups: ['cute'] },
  { id: 'moon', label: 'Crescent Moon', groups: ['cute'] },
  { id: 'cloud', label: 'Kawaii Cloud', groups: ['cute'] },
  { id: 'strawberry', label: 'Strawberry', groups: ['cute'] },
  { id: 'matcha', label: 'Matcha Tea', groups: ['cute'] },
  { id: 'cat', label: 'Kitty', groups: ['cute'] },
  { id: 'butterfly', label: 'Butterfly', groups: ['cute'] },
  // Christian & Faith Pixel Emblems
  { id: 'faith-cross', label: 'Cross', groups: ['faith'] },
  { id: 'faith-ichthys', label: 'Ichthys (Fish)', groups: ['faith'] },
  { id: 'faith-dove', label: 'Dove', groups: ['faith'] },
  { id: 'faith-bible', label: 'Open Bible', groups: ['faith', 'books'] },
  { id: 'faith-praying-hands', label: 'Praying Hands', groups: ['faith'] },
  { id: 'faith-heart-cross', label: 'Heart with Cross', groups: ['faith', 'cute'] },
  { id: 'faith-crown', label: 'Crown', groups: ['faith'] },
  { id: 'faith-church', label: 'Church', groups: ['faith'] },
]

const VILLAGE_GREY = {
  o: '#2b2f3a',
  G: '#4e5463',
  L: '#9ca4b8',
  W: '#dce1ed',
}

const BOOK_EMBLEM_ART = [
  '........................',
  '.....oooooooooooo.......',
  '....oPPPPPPPPPPPPoo.....',
  '...oPPWWWWWWWWWWPPPo....',
  '...oPPWyyyyyyyyWPPPo....',
  '...oPPWyyyyyyyyWPPPo....',
  '...oPPWWWWWWWWWWPPPo....',
  '...oPPPPPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPddPPPPPPPPPPPo....',
  '...oPPWWWWWWWWWWPPPo....',
  '...oPPWWWWrrWWWWPPPo....',
  '....ooWWWWrrWWWWooo.....',
  '......ooooRRooot........',
  '..........rro...........',
  '........................',
  '........................',
]

const EMBLEM_SPRITES = {
  /* ---- Hidden Villages (traced from canonical headband references, metallic grey) ---- */
  'hidden-book': {
    art: [
      '........................',
      '........................',
      '........................',
      '..oooooo........oooooo..',
      '.oGLLLLGoo....ooGLLLLGo.',
      'oGLWWWWLGGo..oGGLWWWWLGo',
      'oGWWWWWWWLGooGLWWWWWWWGo',
      'oGWGGGGWWLGooGLWWGGGGWGo',
      'oGWWWWWWWLGooGLWWWWWWWGo',
      'oGWGGGGWWLGooGLWWGGGGWGo',
      'oGWWWWWWWLGooGLWWWWWWWGo',
      'oGWGGGGWWLGooGLWWGGGGWGo',
      'oGWWWWWWWLGooGLWWWWWWWGo',
      'oGWGGGWWWLGooGLWWWGGGWGo',
      'oGWWWWWWWLGooGLWWWWWWWGo',
      'oGLWWWWWWLGooGLWWWWWWLGo',
      'oGLLLLLLLGGooGGLLLLLLLGo',
      '.oGGGGGGGGGooGGGGGGGGGo.',
      '..ooooooooGLLGoooooooo..',
      '.........oGLLGo.........',
      '.........oGLLGo.........',
      '.........oGooGo.........',
      '.........oo..oo.........',
      '........................',
    ],
    palette: VILLAGE_GREY,
  },
  konoha: {
    art: [
      '........................',
      '........................',
      '........................',
      '...................oo...',
      '..................oGGo..',
      '.................oGGLo..',
      '........oooooo..oGGLo...',
      '......ooGGLLGGooGGLo....',
      '.....oGGLooooGGGLo......',
      '....oGGLo..ooooLLo......',
      '...oGGLo..oGGGGGLo......',
      '...oGGo..oGGLooGGo......',
      '..oGGLo..oGo...oGo......',
      '..oGGo...oGo...oGo......',
      '..oGGo...oGo...oGo......',
      '.oGGGo...oGGo.oGGo......',
      '.oGGLo....oo..oGGo......',
      '.oGoGGo......oGGLo......',
      'oGGo.oGGo...oGGLo.......',
      'oGGoooGGooooGGLo........',
      'oGGGGGGGGGGGGoo.........',
      '.oooooooooooo...........',
      '........................',
      '........................',
    ],
    palette: VILLAGE_GREY,
  },
  suna: {
    art: [
      '........................',
      '....oooooooooooooooo....',
      '....oGGLLLLLLLLLLGGo....',
      '....oGGGGGGGGGGGGGGo....',
      '....oooooooooooooooo....',
      '........................',
      '....oooooooooooooooo....',
      '....oGGLooooooooLGGo....',
      '....oGGo........oGGo....',
      '....oGGo........oGGo....',
      '.....oGGo......oGGo.....',
      '......oGGo....oGGo......',
      '.......oGGo..oGGo.......',
      '........oGo..oGo........',
      '.......oGGo..oGGo.......',
      '......oGGo....oGGo......',
      '.....oGGo......oGGo.....',
      '....oGGo........oGGo....',
      '....oGGo........oGGo....',
      '....oGGo........oGGo....',
      '....oGGLLLLLLLLLLGGo....',
      '....oGGGGGGGGGGGGGGo....',
      '....oooooooooooooooo....',
      '........................',
    ],
    palette: VILLAGE_GREY,
  },
  kiri: {
    art: [
      '........................',
      '........................',
      '..........oo.......oo...',
      '..........oGo......oGo..',
      '..........oGo......oGo..',
      '.........oGGo.....oGGo..',
      '......oooGGLo..oooGGLo..',
      '....ooGGGLoo.ooGGGLoo...',
      '...oGGLooo..oGGLooo.....',
      '...oGGo.....oGGo........',
      '...oGo......oGo.........',
      '...oo.......oo..........',
      '..........oo.......oo...',
      '..........oGo......oGo..',
      '..........oGo......oGo..',
      '.........oGGo.....oGGo..',
      '......oooGGLo..oooGGLo..',
      '....ooGGGLoo.ooGGGLoo...',
      '...oGGLooo..oGGLooo.....',
      '...oGGo.....oGGo........',
      '...oGo......oGo.........',
      '...oo.......oo..........',
      '........................',
      '........................',
    ],
    palette: VILLAGE_GREY,
  },
  kumo: {
    art: [
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '..oooooooo..oooooooooo..',
      '.oGGLLLLGGoGGLLLLLLLLGo.',
      '.oGoo..ooGoGoo......oGo.',
      '.oGo....oGoGo.......oGo.',
      '.oGoo..ooGoGoo......oGo.',
      '.oGGGGGGGGooGGGGGooGGGo.',
      '..oooooooo..ooooGoGooo..',
      '...............oGoGo....',
      '.....oooooooooooGoGoo...',
      '....oGGLLLLLLLLLLLLGGo..',
      '....oGoo..........ooGo..',
      '....oGo............oGo..',
      '....oGGLLLLLLLLLLLLGGo..',
      '.....oooooooooooooooo...',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: VILLAGE_GREY,
  },
  iwa: {
    art: [
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '.....oooooooooo.........',
      '....oGGLLLLLLGGo........',
      '....oGoo....ooGo........',
      '..ooGGo......oGGoo......',
      '.oGGGLo.......oLGGo.....',
      '.oGooo.........ooGGo....',
      '.oGo........ooooooooo...',
      '.oGo.......oGGLLLLLGGo..',
      '.oGo......oGGLooooLGGo..',
      '.oGo.....oGGLo....oLGGo.',
      '.oGo.....oGGo......oGGo.',
      '.oGGo....oGGo......oGGo.',
      '.oGGLLLLoGGo........oGo.',
      '..oooooooGGLoooooooLGGo.',
      '.........oGGGGGGGGGGGGo.',
      '..........oooooooooooo..',
      '........................',
      '........................',
      '........................',
    ],
    palette: VILLAGE_GREY,
  },

  /* ---- Naruto Show Emblems ---- */
  narutomaki: {
    art: [
      '.......ooo....ooo.......',
      '.....ooWWWooooWWWoo.....',
      '....oWWssWWWWWWssWWo....',
      '...oWsWWWWWWWWWWWWsWo...',
      '..oWsWWWppppppppWWWsWo..',
      '.oWWsWWppWWWWWWppWWsWWo.',
      '.oWsWWpWWWWWWWWWWpWWsWo.',
      'oWsWWpWWppppppppWWpWWsWo',
      'oWWsWpWWpWWWWWWpWWpWsWWo',
      'oWsWWpWpWWppppWWpWpWWsWo',
      'oWsWWpWpWpWWWWpWpWpWWsWo',
      'oWsWWpWpWpWppWpWpWpWWsWo',
      'oWsWWpWpWpWWpWpWpWpWWsWo',
      'oWsWWpWpWWppWWpWpWWsWWo.',
      'oWWsWpWWpWWWWWWpWWpWsWo.',
      'oWsWWpWWppppppppWWpWWsWo',
      '.oWsWWpWWWWWWWWWWpWWsWo.',
      '.oWWsWWppppppppppWWsWWo.',
      '..oWsWWWWWWWWWWWWWWsWo..',
      '...oWsWWWWWWWWWWWWsWo...',
      '....oWWssWWWWWWssWWo....',
      '.....ooWWWooooWWWoo.....',
      '.......ooo....ooo.......',
      '........................',
    ],
    palette: { o: '#d988a5', s: '#ffdbe8', W: '#fffcff', p: '#ff5c93' },
  },
  akatsuki: {
    art: [
      '........................',
      '........................',
      '........................',
      '........................',
      '............oooooo......',
      '..........ooWWWWWWoo....',
      '........ooWWRRRRRRWWoo..',
      '.......oWWRRRWWRRRRRWWo.',
      '......oWRRRRWooWRRRRRRWo',
      '.....oWRRRRRWWRWRRRRRRWo',
      '....oWWRRRRRWWWRRRRRRRWo',
      '.oooWRRRRRRRRRRRRRRRRRWo',
      'oWWWRRRRRRRRRRRRWWWRRRWo',
      '.oWRRRRRRRRRRRRWooWRRRWo',
      '..oWRRRWWWRRRRRWWRRRRRWo',
      '..oWRRWooWRRRRRWWRRRRWo.',
      '...oWWWRWRRRRRRRWWRRWWo.',
      '.....oWWRRRRRWRRRRRWWo..',
      '......ooWWWWo.oWWWWoo...',
      '........oooo...oooo.....',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#160d11', W: '#ffffff', R: '#cc1d28' },
  },
  uchiha: {
    art: [
      '........................',
      '........oooooooo........',
      '.......oRRRRRRRRo.......',
      '......oRRRRRRRRRRo......',
      '.....oRRhRRRRRRRRRo.....',
      '....oRRhhhRRRRRRRRRo....',
      '...oRRRRhhRRRRRRRRRRo...',
      '...oRRRRRRRRRRRRRRRRo...',
      '...oRRRRRRRRRRRRRRRRo...',
      '...oRRRRRRRRRRRRRRRRo...',
      '...oRRRRRRRRRRRRRRRRo...',
      '...oRRRRRRRRRRRRRRRRo...',
      '...oWWWWWRRRRRRWWWWWo...',
      '...oWWWWWWWWWWWWWWWWo...',
      '....oWWWWWWWWWWWWWWo....',
      '.....oWWWWWWWWWWWWo.....',
      '......oWWWWWWWWWWo......',
      '.......oWWWWWWWWo.......',
      '........ooWWWWoo........',
      '.........oWWWWo.........',
      '.........oWWWWo.........',
      '.........oWWWWo.........',
      '..........oooo..........',
      '........................',
    ],
    palette: { o: '#26141d', R: '#d9273e', h: '#ff7085', W: '#fffafd' },
  },
  uzumaki: {
    art: [
      '........................',
      '........oooooooo........',
      '......ooRRhhhRRRoo......',
      '.....oRhhWWWhhhRRRo.....',
      '....oRhhWWhhRRRRRdRo....',
      '...oRhhRRooooooRRRddo...',
      '..oRhhRooRRRRRRooRRddo..',
      '..oRhRoRRhhhRRRRRoRddo..',
      '.oRhRRoRhhWWhRRRRRoRddo.',
      '.oRhRoRhhRRRRRRRRRoRddo.',
      '.oRRRoRRRRoRRRRRRRoRddo.',
      '.oRRRoRRRRoRRRRRRRoRddo.',
      '.oRRRoRRRRoRRRRRRRoRddo.',
      '.oRRRoRRRRoRRRRRdRoRddo.',
      '.oRRRoRRRRRooooooRRddRo.',
      '..oRRRoRRddddRRRRRRddo..',
      '..oRRRRoRRRRRRRRRRdddo..',
      '...oRRRRoRRRRRRRRdddo...',
      '....oRRRRooRRRRRdddo....',
      '.....oRRRRRoooRdddo.....',
      '......ooRRRRRoooooo.....',
      '........oooooooo........',
      '........................',
      '........................',
    ],
    palette: { o: '#140c10', R: '#b83c4e', h: '#de6f80', W: '#ffd6dd', d: '#8a2535' },
  },
  sharingan: {
    art: [
      '........................',
      '........oooooooo........',
      '......oooRRRRRRooo......',
      '.....ooRRrrrrrrRRoo.....',
      '....oRRrrrrrrrrrrRRo....',
      '...oRRrrrrrkkrkrrrRRo...',
      '..ooRrrrdddkkkkdrrrRoo..',
      '..oRrrrddrrrrrrddrrrRo..',
      '.ooRrrddWrrrrrrrddrrRoo.',
      '.oRrrrdrrrrrrrrrrdrrrRo.',
      '.oRrrrdrrrrkkrrrrdrrrRo.',
      '.oRrrdrrrrkkkkrrrrdrrRo.',
      '.oRrrkrrrrkkkkrrrrdrrRo.',
      '.oRrrkkrrrrkkrrrrdrrrRo.',
      '.oRrrkkkrrrrrrrrkkkrrRo.',
      '.ooRrkkkrrrrrrrrkkkrRoo.',
      '..oRrrrddrrrrrrkkrrrRo..',
      '..ooRrrrdddrrdddrrrRoo..',
      '...oRRrrrrrddrrrrrRRo...',
      '....oRRrrrrrrrrrrRRo....',
      '.....ooRRrrrrrrRRoo.....',
      '......oooRRRRRRooo......',
      '........oooooooo........',
      '........................',
    ],
    palette: { o: '#360d16', R: '#ba223a', r: '#e83853', d: '#801526', k: '#17060a', W: '#ffdce4' },
  },
  'ms-itachi': {
    art: [
      '........................',
      '........oooooooo........',
      '......oooRRRRRRooo......',
      '.....ooRRrrrrrrRRoo.....',
      '....oRRrrrrrrrrrrRRo....',
      '...oRRrrrrrrrrrrrrRRo...',
      '..ookrrrrrrrrkkkkkkkoo..',
      '..okkrrrrrrrkkkkkkkkko..',
      '.ookkrrrrrrkkkrrrrrrRoo.',
      '.oRkkkrrrrkkkkrrrrrrrRo.',
      '.oRrkkrrrkkkkkkrrrrrrRo.',
      '.oRrkkkrrkkrrkkrrrrrrRo.',
      '.oRrrkkkkkkrrkkrrrrrrRo.',
      '.oRrrrkkkkkkkkkkrrrrrRo.',
      '.oRrrrrrrrkkkkkkrrrrrRo.',
      '.ooRrrrrrrrrrrkkrrrrRoo.',
      '..oRrrrrrrrrrrkkrrrrRo..',
      '..ooRrrrrrrrrrkkrrrRoo..',
      '...oRRrrrrrrrkkkrrRRo...',
      '....oRRrrrrrrkkrrRRo....',
      '.....ooRRrrrkkrRRoo.....',
      '......oooRkkkRRooo......',
      '........oooooooo........',
      '........................',
    ],
    palette: { o: '#2e0a12', R: '#b82038', r: '#e83853', k: '#16060a' },
  },
  'ms-sasuke': {
    art: [
      '........................',
      '........oooooooo........',
      '......oookkkkkkooo......',
      '.....oorkkkkkkkkroo.....',
      '....okrrrrkkkkrrrrko....',
      '...okkkrrrrkkrrrrkkko...',
      '..ookkkrrrrkkrrrrkkkoo..',
      '..okkkkrrrrrrrrrrkkkko..',
      '.ookkkkrrrrRRrrrrkkkkoo.',
      '.okkkkkkrRRRRRRrkkkkkko.',
      '.okkrrrrRRRRRRRRrrrrkko.',
      '.orrrrrrrRRkkRRrrrrrrro.',
      '.orrrrrrrRRkkRRrrrrrrro.',
      '.okkrrrrRRRRRRRRrrrrkko.',
      '.okkkkkkrRRRRRRrkkkkkko.',
      '.ookkkkrrrrRRrrrrkkkkoo.',
      '..okkkkrrrrrrrrrrkkkko..',
      '..ookkkrrrrkkrrrrkkkoo..',
      '...okkkrrrrkkrrrrkkko...',
      '....okrrrrkkkkrrrrko....',
      '.....oorkkkkkkkkroo.....',
      '......oookkkkkkooo......',
      '........oooooooo........',
      '........................',
    ],
    palette: { o: '#2e0a12', k: '#1a070c', R: '#c9223b', r: '#f24b64' },
  },
  'ms-kakashi': {
    art: [
      '........................',
      '........oooooooo........',
      '......oooRRRkRRooo......',
      '.....ooRRrrkkkkRRoo.....',
      '....oRRrrrrkkkkkrRRo....',
      '...oRRrrrrkkkkkkrrRRo...',
      '..ooRrrrrkkkkkkkkrrRoo..',
      '..oRrrrkrrkkkkrrkkrrRo..',
      '.ooRrrkrrrkkkkrrrkrrRoo.',
      '.oRrrkkrrrkkkkrrrrkrrRo.',
      '.oRrrkrrrrkrrkrrrrkrrRo.',
      '.oRrkkrrkkrrrrkkrrkrrRo.',
      '.oRrkkrkkkrrrrkkkkrrrRo.',
      '.oRkkkkkkkkrrkkkkkrrrRo.',
      '.oRkkkkkkkkkkkkkkkkrrRo.',
      '.ookkkkkkkkrrkkkkkkkRoo.',
      '..okkkkkkrrrrrrkkkkkRo..',
      '..ookkrrrrkrrrkkkkkkoo..',
      '...oRRrrrrkkkkkkkkkko...',
      '....oRRrrrrrrrrrrRRo....',
      '.....ooRRrrrrrrRRoo.....',
      '......oooRRRRRRooo......',
      '........oooooooo........',
      '........................',
    ],
    palette: { o: '#2e0a12', R: '#b82038', r: '#e83853', k: '#16060a' },
  },
  rinnegan: {
    art: [
      '........................',
      '........oooooooo........',
      '......oooLLLLLLooo......',
      '.....ooLLLLLLLLLLoo.....',
      '....ooLLLLLooLLLLLoo....',
      '...ooLLLooolloooLLLoo...',
      '..ooLLLolllllllloLLLoo..',
      '..oLLLolWWllllllloLLLo..',
      '.ooLLollWoooooollloLLoo.',
      '.oLLLolloolllloolloLLLo.',
      '.oLLLollollllllolloLLLo.',
      '.oLLolllollKKllollloLLo.',
      '.oLLolllollKKllollloLLo.',
      '.oLLLollollllllolloLLLo.',
      '.oLLLolloolllloolloLLLo.',
      '.ooLLollloooooollloLLoo.',
      '..oLLLolllllllllloLLLo..',
      '..ooLLLolllllllloLLLoo..',
      '...ooLLLooolloooLLLoo...',
      '....ooLLLLLooLLLLLoo....',
      '.....ooLLLLLLLLLLoo.....',
      '......oooLLLLLLooo......',
      '........oooooooo........',
      '........................',
    ],
    palette: { o: '#4e3c70', L: '#c5b0eb', l: '#ded2f7', K: '#2a1d42', W: '#ffffff' },
  },
  kunai: {
    art: [
      '........................',
      '........................',
      '....................o...',
      '..................ooWo..',
      '...............oooWddo..',
      '.............ooWWWddSo..',
      '............oWWWWddSo...',
      '...........oWWWWddSSo...',
      '...........oWWWddSSo....',
      '...........oWWddSSSo....',
      '...........oWddSSSo.....',
      '..........oSddSSSSo.....',
      '.........oWSSSSSoo......',
      '........oWbWSooo........',
      '.......oWbWbo...........',
      '.....ooWbWbo............',
      '....oSWbWbo.............',
      '...oSSoSbo..............',
      '..oSo.oSo...............',
      '..oSo.oSo...............',
      '...oSSSo................',
      '....ooo.................',
      '........................',
      '........................',
    ],
    palette: { o: '#292d38', W: '#f0f4fc', S: '#919ab0', d: '#646c80', b: '#cbd2e0' },
  },

  /* ---- Cute & Aesthetic Pixel Emblems ---- */
  sakura: {
    art: [
      '........................',
      '..........o..o..........',
      '.........oPooPo.........',
      '........oPPooPPo........',
      '........oPPPPPPo........',
      '........oppppppo........',
      '...oooo.oppppppo.oooo...',
      '..oPPPPoooppppoooPPPPo..',
      '...oPPpppopddpopppPPo...',
      '..ooPppppddggddppppPoo..',
      '.oPPPppppgddddgppppPPPo.',
      '..oPPpppdgdyydgdpppPPo..',
      '...oPpppdddyydddpppPo...',
      '....oooooddddddooooo....',
      '......oppdgddgdppo......',
      '.....opppppddpppppo.....',
      '....oPPppppooppppPPo....',
      '....oPPPpppoopppPPPo....',
      '....oPPPPppooppPPPPo....',
      '.....ooPPPo..oPPPoo.....',
      '......oPPo....oPPo......',
      '.......oo......oo.......',
      '........................',
      '........................',
    ],
    palette: { o: '#cc688f', P: '#ffe6f0', p: '#ffb6d1', d: '#ff85b3', g: '#ffd86b', y: '#fff3a8' },
  },
  heart: {
    art: [
      '........................',
      '........................',
      '........................',
      '....ooooo......ooooo....',
      '...oPPPPPoo..ooPPPPPo...',
      '..oPPWWPPPPooPPPPPPPdo..',
      '.oPPWWPPPPPPPPPPPPPPddo.',
      '.oPPWPPPPPPPPPPPPPPPddo.',
      '.oPPPPPPPPPPPPPPPPPPddo.',
      '.oPPPPPPPPPPPPPPPPPPddo.',
      '.oPPPPPPPPPPPPPPPPPPdo..',
      '..oPPPPPPPPPPPPPPPPddo..',
      '...oPPPPPPPPPPPPPPddo...',
      '....oPPPPPPPPPPPPddo....',
      '.....oPPPPPPPPPPddo.....',
      '......oPPPPPPPPddo......',
      '.......oPPPPPPddo.......',
      '........oPPPPddo........',
      '.........oPPddo.........',
      '..........oddo..........',
      '...........oo...........',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#b84c76', P: '#ff8fb8', d: '#eb6c9b', W: '#fff5f9' },
  },
  bow: {
    art: [
      '........................',
      '........................',
      '........................',
      '........................',
      '...ooooo........ooooo...',
      '..oPPPPPoo....ooPPPPPo..',
      '.oPPWWPPPPo..oPPPPPPPpo.',
      '.oPPWPPPPPPooPPPPPPPPpo.',
      '.oPPPPPPPpoPPopPPPPPPpo.',
      '.oPPPPpppoPPPPopppPPPpo.',
      '..oPPpppoPPWWPPopppPPo..',
      '...ooooo.oPPPPo.ooooo...',
      '........oPPppPPo........',
      '.......oPPpoopPPo.......',
      '......oPPpo..opPPo......',
      '.....oPPpo....opPPo.....',
      '....oPPpo......opPPo....',
      '....oPPo........oPPo....',
      '....oPo..........oPo....',
      '.....o............o.....',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#b8567e', P: '#ff9ec2', p: '#eb75a2', W: '#fff5fa' },
  },
  star: {
    art: [
      '........................',
      '...........oo...........',
      '..........oYYo..........',
      '..........oWYo..........',
      '.........oWYYYo.........',
      '.........oWYYYo.........',
      '........oWYYYYYo........',
      '..ooooooWYYYYYYYoooooo..',
      '.oYYYYYYYYYYYYYYYYYYYYo.',
      '..oYYYYYYYYYYYYYYYYYYo..',
      '...oWYYYYYYYYYYYYYYYo...',
      '....oYYYYYYYYYYYYYYo....',
      '.....oYYYYYYYYYYYYo.....',
      '......oYYYYYYYYYYo......',
      '.....oYYYYYYYYYYYYo.....',
      '.....oYYYYYYYYYYYYo.....',
      '....oYYYYYooooYYYYYo....',
      '....oYYYYo....oYYYYo....',
      '...oYYYYo......oYYYYo...',
      '...oYYYo........oYYYo...',
      '...ooYo..........oYoo...',
      '....oo............oo....',
      '........................',
      '........................',
    ],
    palette: { o: '#b8882e', Y: '#ffe07d', W: '#fff8d4' },
  },
  moon: {
    art: [
      '........................',
      '........................',
      '.........oooooo.........',
      '.......ooYYYYYYo........',
      '......oWWYYYYYo...s.....',
      '.....oWWYYYYYo...sss....',
      '....oWWYYYYYo.....s.....',
      '....oWYYYYYo............',
      '...oWWYYYYo.............',
      '...oWYYYYYo.............',
      '...oWYYYYYo.......s.....',
      '...oWYYYYYo.............',
      '...oWYYYYYo.............',
      '...oWYYYYYo.............',
      '....oWYYYYYo............',
      '....oYYYYYYYo....oo.....',
      '.....oYYYYYYYoooYYo.....',
      '......oYYYYYYYYYYo......',
      '.......ooYYYYYYoo.......',
      '.........oooooo.........',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#a87d2d', Y: '#ffe385', W: '#fff8d9', s: '#ffdf78' },
  },
  cloud: {
    art: [
      '........................',
      '........................',
      '........................',
      '........................',
      '.........oooooo.........',
      '.......ooWWWWWWoo.......',
      '......oWWWWWWWWWWo......',
      '....ooWWWWWWWWWWWWoo....',
      '...oWWWWWWWWWWWWWWWWo...',
      '..oWWWWWWWWWWWWWWWWWWo..',
      '.oWWWWWWWWWWWWWWWWWWWWo.',
      '.oWWWWWkWWWWWWWWkWWWWWo.',
      '.oWWWWkWkWWWWWWkWkWWWWo.',
      '.oWWppWWWWWWWWWWWWppWWo.',
      '.oWWWWWWWWkWWkWWWWWWWWo.',
      '.oWWWWWWWWWkkWWWWWWWWWo.',
      '..oWWbbbbbbbbbbbbbbWWo..',
      '...ooWWWWbbbbbbWWWWoo...',
      '.....oooooooooooooo.....',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#7698bd', W: '#ffffff', b: '#dceeff', p: '#ffa6c4', k: '#423247' },
  },
  strawberry: {
    art: [
      '........................',
      '...........oo...........',
      '..........oGGo..........',
      '......ooooGGGGoooo......',
      '.....oGGGGGGGGGGGGo.....',
      '....ooGGooGGGGooGGoo....',
      '...oRRoo..oooo..ooRRo...',
      '..oRRRRRooooooooRRRRRo..',
      '..oRRyRRRRRRRRRRyRRRRo..',
      '.oRRRRRRRRRyRRRRRRRRRRo.',
      '.oRRRyRRRRRRRRRRRyRRRRo.',
      '.oRRRRRRRRRRRRRRRRRRRRo.',
      '..oRRRRyRRRRRRRyRRRRRo..',
      '..oRRRRRRRRRRRRRRRRRRo..',
      '...oRRRRRRyRRRRRRRRRo...',
      '...oRRRyRRRRRRRyRRRRo...',
      '....oRRRRRRRRRRRRRRo....',
      '.....oRRRRRyRRRRRRo.....',
      '......oRRRRRRRRRRo......',
      '.......oRRRRRRRRo.......',
      '........ooRRRRoo........',
      '..........oooo..........',
      '........................',
      '........................',
    ],
    palette: { o: '#9e2e49', R: '#ff6685', y: '#ffe699', G: '#6ec78c' },
  },
  matcha: {
    art: [
      '........................',
      '........s....s..........',
      '.......s....s...........',
      '........s....s..........',
      '.......s....s...........',
      '........................',
      '....oooooooooooo........',
      '...oWWGGGGGGGGWWo.......',
      '..oWWGggggggggGWWo......',
      '..oWWGGGGGGGGGGWWoooo...',
      '..oWWWWWWWWWWWWWWo..oo..',
      '..oWWppppppppppWWo...o..',
      '..oWWpWWWWWWWWpWWo...o..',
      '..oWWpWWWWWWWWpWWo...o..',
      '..oWWpWWWWWWWWpWWo..oo..',
      '..oWWppppppppppWWoooo...',
      '..oWWWWWWWWWWWWWWo......',
      '...oWWWWWWWWWWWWo.......',
      '....oWWWWWWWWWWo........',
      '..oooWWWWWWWWWWooo......',
      '.oWWWWWWWWWWWWWWWWo.....',
      '..oooooooooooooooo......',
      '........................',
      '........................',
    ],
    palette: { o: '#5d4a52', W: '#fff9fc', G: '#72ba84', g: '#a6e0b3', p: '#f7c1d6', s: '#d9c6cf' },
  },
  cat: {
    art: [
      '........................',
      '........................',
      '....oo............oo....',
      '...oWWo..........oWWo...',
      '...oWpo..........opWo...',
      '..oWWppo........oppWWo..',
      '..oWWppooooooooooppWWo..',
      '..oWWWWWWWWWWWWWWWWWWo..',
      '..oWWWWWWWWWWWWWWWWWWo..',
      '.oWWWWWWWWWWWWWWWWWWWWo.',
      '.oWWWWWkWWWWWWWWkWWWWWo.',
      '.oWWWWWkWWWWWWWWkWWWWWo.',
      'ooWWppWWWWWppWWWWWppWWoo',
      '.oWWWWWWWWkWWkWWWWWWWWo.',
      'ooWWWWWWWWWkkWWWWWWWWWoo',
      '.oWWWWWWWWWWWWWWWWWWWWo.',
      '..oWWWWWWWWWWWWWWWWWWo..',
      '...ooWWWWWWWWWWWWWWoo...',
      '.....oooooooooooooo.....',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#6b4c5b', W: '#fffaf5', p: '#ff9ec0', k: '#3d2833' },
  },
  butterfly: {
    art: [
      '........................',
      '........................',
      '.........o....o.........',
      '..........o..o..........',
      '...oooo....oo....oooo...',
      '..oLLLLoo..ok..ooLLLLo..',
      '.oLLWWLLLo.ok.oLLLWWLLo.',
      '.oLLWLLLLLookooLLLLWLLo.',
      '.oLLLLPPPLookooLPPPLLLo.',
      '.oLLLPPPPPookooPPPPPLLo.',
      '..oLLPPPPBookooBPPPPLo..',
      '...ooPPPPBookooBPPPoo...',
      '....oPPPPLookooLPPPo....',
      '...oPPPWPPookooPPWPPo...',
      '...oPPPPPPookooPPPPPo...',
      '...oPPPPPoo.k.ooPPPPo...',
      '....ooPPoo..o..ooPPoo...',
      '......oo........oo......',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#664a85', L: '#c8a8f5', P: '#ff9ec7', B: '#ffe699', W: '#fffaff', k: '#47315e' },
  },
  /* ---- Colored Book Emblems ---- */
  book: {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#6e3b52', P: '#f09ebb', d: '#d6789c', W: '#fff9fc', y: '#ffe38a', r: '#ff6694', R: '#ff6694', t: '#6e3b52' },
  },
  'book-red': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#6e1e2a', P: '#e35d6e', d: '#ba3a4b', W: '#fff7f8', y: '#ffe38a', r: '#ffd066', R: '#ffd066', t: '#6e1e2a' },
  },
  'book-orange': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#753c14', P: '#f59c56', d: '#d6762f', W: '#fffaf5', y: '#fff0a8', r: '#ff6e52', R: '#ff6e52', t: '#753c14' },
  },
  'book-yellow': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#785d12', P: '#f7d863', d: '#d9b336', W: '#fffef5', y: '#fff4c2', r: '#ff8a66', R: '#ff8a66', t: '#785d12' },
  },
  'book-green': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#225938', P: '#72c48c', d: '#4d9e68', W: '#f5fff8', y: '#ffe88a', r: '#ff7fa8', R: '#ff7fa8', t: '#225938' },
  },
  'book-blue': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#224173', P: '#70a4eb', d: '#4a7bc4', W: '#f5faff', y: '#ffe88a', r: '#ff7fa8', R: '#ff7fa8', t: '#224173' },
  },
  'book-purple': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#4d2e75', P: '#c39ef0', d: '#9c71d4', W: '#faf7ff', y: '#ffe88a', r: '#ff7fa8', R: '#ff7fa8', t: '#4d2e75' },
  },
  'book-brown': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#452817', P: '#a67556', d: '#7d5238', W: '#fdf8f3', y: '#ffe082', r: '#d9534f', R: '#d9534f', t: '#452817' },
  },
  'book-white': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#6f6c7d', P: '#f4f2f7', d: '#d5d2e0', W: '#ffffff', y: '#f5d27a', r: '#f08db5', R: '#f08db5', t: '#6f6c7d' },
  },
  'book-black': {
    art: BOOK_EMBLEM_ART,
    palette: { o: '#121017', P: '#363240', d: '#211e29', W: '#eeeaf5', y: '#f2cf66', r: '#e05375', R: '#e05375', t: '#121017' },
  },

  /* ---- Medical & Anatomy Pixel Emblems ---- */
  'med-heart': {
    art: [
      '........................',
      '.........oo.oo..........',
      '........oRo.oRo.........',
      '.....oooRRoooRRo........',
      '....oBBooRRRRRRRo.......',
      '....oBbBoRRrRRRRRo......',
      '....oBBBoRRooRRRRo......',
      '....oBBBoRRo.oRRRo.oo...',
      '....oBBooRRoooRRRooBBo..',
      '...ooRRRRRRRRRRRRRoBbo..',
      '..oRRrWWWRRRRRRRRRooBo..',
      '..oRRrWWRRRRRdRRRRRRo...',
      '..oRRrRRRRRRddRRRRRRo...',
      '..oRRRRRRRRdRRRRdRRRo...',
      '...oRRRRRRddRRRddRRo....',
      '...oRRRRRRdRRRRdRRRo....',
      '....oRRRRRRRRRRdRRo.....',
      '....oRRRRRRRRRddRRo.....',
      '.....oRRRRRRRddRRo......',
      '......oRRRRRdddRo.......',
      '.......ooRRRddoo........',
      '.........ooRddo.........',
      '...........ooo..........',
      '........................',
    ],
    palette: { o: '#521420', R: '#d93852', r: '#f2667c', d: '#a62038', W: '#ffd6de', B: '#4f7ec4', b: '#82adf0' },
  },
  'med-brain': {
    art: [
      '........................',
      '......oooo....oooo......',
      '....ooPPppooooPPppoo....',
      '...oPPWWPPPooPPPWWPPo...',
      '..oPPWPPddPooPddPPWPPo..',
      '..oPPPddPPPooPPPddPPPo..',
      '.oPPPddPPPPooPPPPddPPPo.',
      '.oPPWPPPPPPooPPPPPPWPPo.',
      '.oPPPPPddPPooPPddPPPPPo.',
      '.oPPddPPPPPooPPPPPddPPo.',
      '.oPPdPPddPPooPPddPPdPPo.',
      '.oPPPPPPPPPooPPPPPPPPPo.',
      '.oPPddPPPPPooPPPPPddPPo.',
      '..oPPddPPPPooPPPPddPPo..',
      '..oPPPPPddPooPddPPPPPo..',
      '..oPPddPPPPooPPPPddPPo..',
      '...oPPPPPPPooPPPPPPPo...',
      '....ooPPPooPPooPPPoo....',
      '......ooooPddPoooo......',
      '.........oPddPo.........',
      '.........oPPddo.........',
      '..........oPdo..........',
      '..........oooo..........',
      '........................',
    ],
    palette: { o: '#6e344b', P: '#f7a6be', p: '#ffcad9', d: '#d97c9a', W: '#fff0f5' },
  },
  'med-lungs': {
    art: [
      '........................',
      '..........oooo..........',
      '..........oTTo..........',
      '..........otto..........',
      '..........oTTo..........',
      '..........otto..........',
      '..........oTTo..........',
      '.....oooo.otto.oooo.....',
      '...ooPPppooTTooppPPoo...',
      '..oPPWWPPPoTToPPPWWPPo..',
      '..oPPWPPPPo..oPPPPWPPo..',
      '.oPPPPPPPPo..oPPPPPPPPo.',
      '.oPPPPPPdPo..oPdPPPPPPo.',
      '.oPPPPPPdPo..oPdPPPPPPo.',
      '.oPPPPPPdPo..oPdPPPPPPo.',
      '.oPPPPPddPo..oPddPPPPPo.',
      '.oPPPPPddo....oddPPPPPo.',
      '.oPPPPPddo....oddPPPPPo.',
      '.oPPPPddo......oddPPPPo.',
      '..oPPPddo......oddPPPo..',
      '..oPPddoo......ooddPPo..',
      '...oooo..........oooo...',
      '........................',
      '........................',
    ],
    palette: { o: '#6e3044', P: '#f79ab2', p: '#ffc4d4', d: '#d96e8c', W: '#fff0f4', T: '#c2d4e8', t: '#8da8c7' },
  },
  'med-stomach': {
    art: [
      '........................',
      '.........oooo...........',
      '.........oPPo...........',
      '.........oPdo...........',
      '.........oPPo.ooooo.....',
      '.........oPPooPPpppoo...',
      '.........oPPPPWWPPPPPo..',
      '.........oPPPWPPPPPPPo..',
      '.........oPPPPPPPPPPPdo.',
      '..........ooPPPPPPPPPdo.',
      '.....oooo..oPPPPPPPPPdo.',
      '...ooPPPPoooPPPPPPPPPdo.',
      '..oPPWWPPPPPPPPPPPPPPdo.',
      '..oPPddPPPPPPPPPPPPPPdo.',
      '..oPPo.ooPPPPPPPPPPPddo.',
      '..oPPo...oPPPPPPPPPPddo.',
      '..oPdo....oPPPPPPPPddo..',
      '..ooo......oPPPPPPddo...',
      '............oPPPPddo....',
      '.............ooPddo.....',
      '...............ooo......',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#6e3038', P: '#f2948a', p: '#ffbfb8', d: '#cc685e', W: '#ffecea' },
  },
  'med-kidney': {
    art: [
      '........................',
      '........................',
      '..ooooo..........ooooo..',
      '.oRRrrRo........oRrrRRo.',
      'oRRWWRRRo......oRRWWRRRo',
      'oRRWRRRRo......oRRWRRRRo',
      'oRRRRRRdo......odRRRRRRo',
      'oRRRRRRoo......ooRRRRRRo',
      'oRRRRRRoouo..ouooRRRRRRo',
      'oRRRRRRoouo..ouooRRRRRRo',
      'oRRRRRRo.ou..uo.oRRRRRRo',
      'oRRRRRRooou..uoooRRRRRRo',
      'oRRRRRddoou..uooddRRRRRo',
      'oRRRRRddoou..uooddRRRRRo',
      '.oRRRddo.ou..uo.oddRRRo.',
      '..ooooo..ou..uo..ooooo..',
      '.........ou..uo.........',
      '.........ou..uo.........',
      '.........ou..uo.........',
      '.........ou..uo.........',
      '.........oo..oo.........',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#4f1e24', R: '#b84b52', r: '#d97278', d: '#8a2f36', W: '#f5b8bc', u: '#edd48e' },
  },
  'med-liver': {
    art: [
      '........................',
      '........................',
      '........................',
      '........................',
      '......oooooo............',
      '....ooRRrrrRoo..........',
      '...oRRWWrrrrRRoooo......',
      '..oRRWrrrrRRRRdRRRooo...',
      '.oRRrrrrrrrrRRdRRRRRRo..',
      '.oRRrrrrrrrrRRdRRRRRRRo.',
      '.oRRRRRRRRRRRRdRRRRRRRo.',
      '.oRRRRRRRRRRRRdRRRRRRRo.',
      '.oRRRRRRRRRRRRRRRRRRoo..',
      '.oRRRRRRRRRRRRRRRRoo....',
      '.oRRRRRRRRdRRRRRoo......',
      '.oRRRRRRRddooGoo........',
      '.oRRRRRRddoGGgGo........',
      '..oRRRRddooGGGGo........',
      '..oRRRddo..oooo.........',
      '...ooRddo...............',
      '.....ooo................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#4a1b1f', R: '#a63d40', r: '#cc6265', d: '#7a262a', W: '#eba4a6', G: '#6ec27c', g: '#a6e8b1' },
  },
  'med-bone': {
    art: [
      '........................',
      '........................',
      '.............ooo........',
      '............oWWWo.......',
      '...........oWWWWWo......',
      '...........oWWWWWo.ooo..',
      '............oWWWWooWWWo.',
      '...........oWWWWWWWWssWo',
      '..........oWWWWWWWWWssWo',
      '.........oWWWWWWssdddso.',
      '........oWWWWWsssdoooo..',
      '.......oWWWWWsssdo......',
      '......oWWWWWsssdo.......',
      '.....oWWWWWsssdo........',
      '..ooooWWWWsssdo.........',
      '.oWWWWWWWWssdo..........',
      '.oWWWWWWWWsdo...........',
      '..oWWooWWWssdo..........',
      '...oo.oWWWWsdo..........',
      '......oWWWssdo..........',
      '.......oossdo...........',
      '.........ooo............',
      '........................',
      '........................',
    ],
    palette: { o: '#6b5e57', W: '#fffcf7', s: '#ebe2d5', d: '#cfc2b2' },
  },
  'med-stethoscope': {
    art: [
      '........................',
      '....oo......oo..........',
      '...oSSo....oSSo.........',
      '...oSSo....oSSo.........',
      '...oSo......oSo.........',
      '...oTo......oTo.........',
      '...oTo......oTo.........',
      '...oTTo....oTTo.........',
      '....oTTo..oTTo..........',
      '.....ooTToTToo....oooo..',
      '.......ooTToo....oSSSSo.',
      '........oTTo....oSWWWSSo',
      '........oTTo....oSWWWSSo',
      '........oTTo....oSSssSSo',
      '........oTTo.....ooSSoo.',
      '........oTTo.......oTo..',
      '........oTTo.......oTo..',
      '........oTTo.......oTo..',
      '........oTTo.......oTo..',
      '.........oTTo.....oTTo..',
      '..........ooTToooTToo...',
      '............ooTTTTo.....',
      '..............oooo......',
      '........................',
    ],
    palette: { o: '#253547', T: '#5fa3c7', S: '#d9e2ec', s: '#9aa8b8', W: '#ffffff' },
  },
  'med-pills': {
    art: [
      '........................',
      '........................',
      '............oooo........',
      '..........ooRRRRoo......',
      '.........oRRrWWRRRo.....',
      '........oRRrWWRRRRRo....',
      '.......oRRrWRRRRRRRo....',
      '......ooWoRRRRRRRRo.....',
      '.....oWWWWoRRRRRRo......',
      '....oWWWWWWoRRRRo.......',
      '...oWWWWWWssoRRo........',
      '..oWWWWWWWWssoo...oooo..',
      '..oWWWWWWWWWso..oBBbbBo.',
      '..oWWWWWWssWWo.oBbWWBBBo',
      '...oWWWWssWWo..oBBoooBBo',
      '....oWWssWWo...oBBBBBBBo',
      '.....ooWWoo.....oBBBBBo.',
      '.......oo........ooooo..',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#522436', R: '#f25c78', r: '#ff96aa', W: '#fffcff', s: '#dfe6f2', B: '#73b9f5', b: '#b8deff' },
  },
  'med-test-tube': {
    art: [
      '........................',
      '..oooooooo..............',
      '..oWWGGGGoo...oooooooo..',
      '...oWGGGGo....oWWGGGGoo.',
      '...oWGGGGo.....oWGGGGo..',
      '...oWGGGGo.....oWGGGGo..',
      '...oWGGGGo.....oWGGGGo..',
      '...oWGmGGo.....oWGGGGo..',
      '...oWGGGGo.....oWGpGGo..',
      '...oWmmMMo.....oWGGGGo..',
      '...oWMMMMo.....oWppPPo..',
      '...oWMmMMo.....oWPPPPo..',
      '...oWMMMMo.....oWPpPPo..',
      '...oWMMmMo.....oWPPPPo..',
      '...oWMMMMo.....oWPPpPo..',
      '...oWMMMMo.....oWPPPPo..',
      '...oWMMMMo.....oWPPPPo..',
      '...oWMMMMo.....oWPPPPo..',
      '...oWMMMMo.....oWPPPPo..',
      '....oMMMo......oWPPPPo..',
      '.....ooo........oPPPo...',
      '.................ooo....',
      '........................',
      '........................',
    ],
    palette: { o: '#2f4557', G: '#d9f2ff', W: '#ffffff', M: '#5fd69b', m: '#a8f2cc', P: '#f279b0', p: '#ffb8d8' },
  },
  'med-syringe': {
    art: [
      '........................',
      '.................oo.....',
      '................oSSo....',
      '...............oSSWSo...',
      '................oSSWSo..',
      '.............oo..oSoSSo.',
      '............oSSo.oSo.oo.',
      '...........oSSWSoSo.....',
      '..........oGWWGSoo......',
      '.........oGWWGGSSo......',
      '........oGWWoGGGSSo.....',
      '.......oGWWBBGGGGSo.....',
      '......oGWWBBBGGGo.......',
      '.....oGWbBBBBGGo........',
      '....oGWbBBBBBGo.........',
      '...ooGBBBBBGGo..........',
      '...oSSoBBBGGo...........',
      '....ooSSSGGo............',
      '....oSooooo.............',
      '...oSo..................',
      '..oSo...................',
      '.oo.....................',
      '........................',
      '........................',
    ],
    palette: { o: '#2f4254', G: '#e3f3ff', W: '#ffffff', B: '#6eb8f5', b: '#a8d8ff', S: '#9fb0c2' },
  },
  'med-bandage': {
    art: [
      '........................',
      '........................',
      '..............oooo......',
      '............ooTTTTto....',
      '...........oTTtTTtTTo...',
      '..........oTThtTThTTTo..',
      '.........oTTtTTTTTtTTo..',
      '........oTThTTPPPTTdTo..',
      '.......oTTTtTPPPPPddTo..',
      '......oTTTTTPPPPPPPdo...',
      '.....oTTTTTPPPPPPPdo....',
      '....oTTtTTTPPPPPPdo.....',
      '...oTThTTTTPPPPPdo......',
      '..oTTtTTThTTPPPdo.......',
      '..oTTTtTTTTTTddo........',
      '..oTThtTThTTddo.........',
      '...oTTTtTTTddo..........',
      '....oTTTTdddo...........',
      '.....ooTTddo............',
      '.......oooo.............',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#6e472b', T: '#e8b98a', t: '#f7d5b2', d: '#c99260', P: '#fff5eb', h: '#9e6b44' },
  },
  'med-cross': {
    art: [
      '........................',
      '........................',
      '........oooooooo........',
      '........oRRRRRRo........',
      '........oRrrrrRo........',
      '........oRrRRdRo........',
      '........oRrRRdRo........',
      '........oRrRRdRo........',
      '..oooooooRrRRdRooooooo..',
      '..oRRRRrrRRRRRRrrrrRRo..',
      '..oRrRRRRRRRRRRRRRRdRo..',
      '..oRrRRRRRRRRRRRRRRdRo..',
      '..oRrRRRRRRRRRRRRRRdRo..',
      '..oRrRRRRRRRRRRRRRRdRo..',
      '..oRddddRRRRRRRRddddRo..',
      '..oooooooRrRRdRooooooo..',
      '........oRrRRdRo........',
      '........oRrRRdRo........',
      '........oRrRRdRo........',
      '........oRddddRo........',
      '........oRRRRRRo........',
      '........oooooooo........',
      '........................',
      '........................',
    ],
    palette: { o: '#731d2d', R: '#e63e56', r: '#ff7d90', d: '#b8253d' },
  },
  'med-dna': {
    art: [
      '........................',
      '.....oo..........oo.....',
      '....oBBo........oPPo....',
      '....oBBoYYYYGGGGooPo....',
      '.....oBBo......oPPo.....',
      '......oBBoGGGGooPo......',
      '.......ooBBoPPoo........',
      '.........oPBBo..........',
      '........oPPoBBo.........',
      '.......oPPooBBBo........',
      '......oPPoYYYYBBo.......',
      '.....oPPo......oBBo.....',
      '.....oPPoGGGGYYoBBo.....',
      '.....oPPo......oBBo.....',
      '......oPPoYYYYoBBo......',
      '.......ooPPoBBoo........',
      '.........oBPBo..........',
      '........oBBoPPo.........',
      '.......oBBo..oPPo.......',
      '......oBBoGGGGooPo......',
      '.....oBBo......oPPo.....',
      '....oBBoYYYYGGGGooPo....',
      '.....oo..........oo.....',
      '........................',
    ],
    palette: { o: '#2b385c', B: '#6ba4f0', P: '#f078ad', Y: '#ffd966', G: '#6fd49b' },
  },
  'med-microscope': {
    art: [
      '........................',
      '.......oooo.............',
      '......oSSSSo............',
      '.......oWWSo............',
      '.......oWWSo............',
      '........oWWSoo..........',
      '........oWWSBBoo........',
      '........oWWSoBBo........',
      '.........oWWSoSSoo......',
      '.........oSSSo.oSSo.....',
      '..........ooo...oSSo....',
      '....ooooooooo...oSSo....',
      '....oSSSSSSSo...oSSo....',
      '....ooooooooo..oSSSo....',
      '........oSSo..oSSSo.....',
      '........ooo..oSSSo......',
      '............oSSSo.......',
      '......ooooooSSSo........',
      '....ooWWWWSSSSSSoo......',
      '...oWWWWWWWWSSSSSSo.....',
      '...oSSSSSSSSddddddo.....',
      '...oooooooooooooooo.....',
      '........................',
      '........................',
    ],
    palette: { o: '#2b3242', W: '#f2f5fa', S: '#c2cbd9', d: '#7c879c', B: '#6da8e8' },
  },
  'med-ecg': {
    art: [
      '........................',
      '........................',
      '..oooooooooooooooooooo..',
      '.oBBBBBBBBBBBBBBBBBBBBo.',
      '.oBBBBBBBBBBBBBBBRBRBBo.',
      '.oBBBBBBBBBgBBBBBRRRBBo.',
      '.oBBBBBBBBBgBBBBBBRBBBo.',
      '.oBBBBBBBBGgGBBBBBBBBBo.',
      '.oBBBBBBBBGBGBBBBBBBBBo.',
      '.oBBBBBBBGBBGBBBBBBBBBo.',
      '.oBBBBBBBGBBGBBBBBBBBBo.',
      '.oBBBBBBGBBBGBBGGGBBBBo.',
      '.oBBGGBBGBBBGBGBBGBBBBo.',
      '.oGGGBGGGBBBGGBBBGgggGo.',
      '.oBBBBBBBBBBGGBBBBBBBBo.',
      '.oBBBBBBBBBBGGBBBBBBBBo.',
      '.oBBBBBBBBBBBBBBBBBBBBo.',
      '.oBBBBBBBBBBBBBBBBBBBBo.',
      '..oooooooooooooooooooo..',
      '........oBBBBBo.........',
      '.....oooBBBBBBBooo......',
      '.....ooooooooooooo......',
      '........................',
      '........................',
    ],
    palette: { o: '#203b3e', B: '#2a5256', G: '#5cf0b5', g: '#a6ffdc', R: '#ff6b8a' },
  },

  /* ---- Christian & Faith Pixel Emblems ---- */
  'faith-cross': {
    art: [
      '........................',
      '.........oooooo.........',
      '.........oWWYYo.........',
      '....s....oWYYGo....s....',
      '...sss...oWYYGo...sss...',
      '....s....oWYYGo....s....',
      '...oooooooWYYGooooooo...',
      '...oWWYYYYYYYYYYYYYYo...',
      '...oWYYYYYWWYYYYYYGGo...',
      '...oWGGGGGWYGGGGGGGGo...',
      '...oooooooWYYGooooooo...',
      '.........oWYYGo.........',
      '.........oWYYGo.........',
      '.........oWYYGo.........',
      '.........oWYYGo.........',
      '.........oWYYGo.........',
      '.........oWYYGo.........',
      '.........oWYYGo.........',
      '.........oWYYGo.........',
      '.........oWYYGo.........',
      '.........oWGGGo.........',
      '.........oGGGGo.........',
      '.........oooooo.........',
      '........................',
    ],
    palette: { o: '#8c5e20', W: '#fff9db', Y: '#ffd966', G: '#e0a538', s: '#ffea99' },
  },
  'faith-ichthys': {
    art: [
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '.......ooooooooo........',
      '.....ooBBWWWWWBBoo...oo.',
      '....oBWWBoooooBWWBo.oBBo',
      '...oBWWBo.....oBWWooBWBo',
      '..oBWWBo..oo...oBWWBWWo.',
      '.oBWWBo...oo....oBWWBo..',
      'oBWWBo...........oBWBo..',
      'oBWWBo...........oBWBo..',
      '.oBWWBo.........oBWWBo..',
      '..oBWWBo.......oBWWBWWo.',
      '...oBWWBo.....oBWWooBWBo',
      '....oBWWBoooooBWWBo.oBBo',
      '.....ooBBBBBBBBBoo...oo.',
      '.......ooooooooo........',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#3a5d8a', B: '#82bdf2', W: '#e8f5ff' },
  },
  'faith-dove': {
    art: [
      '........................',
      '........................',
      '................ooo.....',
      '..............ooWWWo....',
      '.............oWWWWWoo...',
      '.....oooo...oWWWWWWWo...',
      '....oWWWWo.oWWWWssWWo...',
      '...oWkWWWWoWWWWssWWWo...',
      '.ooYWWWWWWWWWWssWWWo....',
      'oggoWWWWWWWWsssWWWo.....',
      '.og.ooWWWWWWssWWoo......',
      '.....oWWWWWWWWWoo.......',
      '.....oWWWWWWWWWWoo......',
      '......oWWWWWWWWWWoo.....',
      '.......oWWssssWWWWoo....',
      '........ooWWsssWWWWWoo..',
      '..........ooWWssWWWWWWo.',
      '............oooWWsssWWo.',
      '..............ooWWssWo..',
      '................ooooo...',
      '........................',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#5b6f8a', W: '#ffffff', s: '#d6e6f7', k: '#2d3b4d', Y: '#f5be4f', g: '#6ec78c' },
  },
  'faith-bible': {
    art: [
      '..........oooo..........',
      '..........oWYo..........',
      '........oooWYooo........',
      '........oWYYYYGo........',
      '........oooGYooo........',
      '..........oGYo..........',
      '..........oooo..........',
      '..oooooo........oooooo..',
      '.oBWWWWBoo....ooBWWWWBo.',
      'oBWWllllWBo..oBWllllWWBo',
      'oBWWWWWWWWBoBoWWWWWWWWBo',
      'oBWWllllWWBoBoWWllllWWBo',
      'oBWWWWWWWWBoBoWWWWWWWWBo',
      'oBWWllllWWBoBoWWllllWWBo',
      'oBWWWWWWWWBoBoWWWWWWWWBo',
      'oBWWllllWWBoBoWWllllWWBo',
      'oBWWWWWWWWBoBoWWWWWWWWBo',
      'oBBBBBBBBBBooBBBBBBBBBBo',
      '.ooooooooooYYoooooooooo.',
      '..........oYYo..........',
      '..........oGYo..........',
      '..........oGGoo.........',
      '...........ooo..........',
      '........................',
    ],
    palette: { o: '#57283b', B: '#b85b7c', W: '#fffaf2', l: '#d6b4c2', Y: '#ffd966', G: '#de9f32' },
  },
  'faith-praying-hands': {
    art: [
      '........................',
      '....s..............s....',
      '...sss....oooo....sss...',
      '....s....oHooHo....s....',
      '.........oHooSo.........',
      '........oHHooHHo........',
      '........oHHooHSo........',
      '.......oHHHooHHSo.......',
      '.......oHHHooHHSo.......',
      '......oHHHHooHHHSo......',
      '......oHHHHooHHHSo......',
      '.....oHHHHHooHHHHSo.....',
      '.....oHHHHSooSHHHSo.....',
      '.....oHHHHSooSHHHSo.....',
      '......oHHHSooSHHSo......',
      '......oHHSSooSSHSo......',
      '.....ooHSSooooSSHoo.....',
      '....oPPPPPooooPPPPPo....',
      '....oPWWPPo..oPPWWPo....',
      '...oPPPPPPo..oPPPPPPo...',
      '...oPddddPo..oPddddPo...',
      '...ooooooo....ooooooo...',
      '........................',
      '........................',
    ],
    palette: { o: '#6e453b', H: '#ffe4cf', S: '#ebbfa0', P: '#f09ebb', W: '#ffdce9', d: '#cc7494', s: '#ffe07d' },
  },
  'faith-heart-cross': {
    art: [
      '........................',
      '........................',
      '........................',
      '....ooooo......ooooo....',
      '...oPPPPPoo..ooPPPPPo...',
      '..oPPWWPPPPooPPPPPPPdo..',
      '.oPPWWPPPPkkkkPPPPPPddo.',
      '.oPPWPPPPPkWYkPPPPPPddo.',
      '.oPPPPPkkkkWYkkkkPPPddo.',
      '.oPPPPPkWYYYYYYGkPPPddo.',
      '.oPPPPPkGGWYYGGGkPPPddo.',
      '..oPPPPkkkkWYkkkkPPddo..',
      '...oPPPPPPkWYkPPPPddo...',
      '....oPPPPPkWYkPPPddo....',
      '.....oPPPPkWGkPPddo.....',
      '......oPPPkkkkPddo......',
      '.......oPPPPPPddo.......',
      '........oPPPPddo........',
      '.........oPPddo.........',
      '..........oddo..........',
      '...........oo...........',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#b84c76', P: '#ff8fb8', d: '#eb6c9b', W: '#fff8db', Y: '#ffd966', G: '#e0a538', k: '#8c5e20' },
  },
  'faith-crown': {
    art: [
      '........................',
      '........................',
      '...........oo...........',
      '..........oWWo..........',
      '...........oo...........',
      '..oo......oYYo......oo..',
      '.oWWo....oWYYYo....oWWo.',
      '..oo.....oWYYYo.....oo..',
      '..oYo...oWYYYYYo...oYo..',
      '..oYYo..oWYYYYYo..oYYo..',
      '..oWYYooWYYYYYYYooYYGo..',
      '..oWYYYYYYYYYYYYYYYYGo..',
      '..oWYYYYYYYYYYYYYYYYGo..',
      '..oWYYPPYYYBBYYYPPYYGo..',
      '..oWYYPPYYYBBYYYPPYYGo..',
      '..oWYYYYYYYYYYYYYYYYGo..',
      '..oGGGGGGGGGGGGGGGGGGo..',
      '..oooooooooooooooooooo..',
      '..oWYYYYYYYYYYYYYYYYGo..',
      '..oGGGGGGGGGGGGGGGGGGo..',
      '...oooooooooooooooooo...',
      '........................',
      '........................',
      '........................',
    ],
    palette: { o: '#8c5a18', Y: '#ffd866', W: '#fff9db', G: '#de9f32', P: '#ff78a8', B: '#72b8f5' },
  },
  'faith-church': {
    art: [
      '..........oooo..........',
      '..........oYYo..........',
      '........oooYYooo........',
      '........oYYYYYYo........',
      '........oooYYooo........',
      '..........oYYo..........',
      '.........oRRRRo.........',
      '........oRRrrRRo........',
      '.......oRRRrrRRRo.......',
      '......oRRRRRRRRRRo......',
      '......oooooooooooo......',
      '.......oWWooooWWo.......',
      '......ooWWoYYoWWoo......',
      '....ooRRRRRRRRRRRRoo....',
      '...oRRRrrRRRRRRrrRRRo...',
      '..oooooooooooooooooooo..',
      '...oWWWWWWWWWWWWWWWWo...',
      '...oWBBWWooooooWWBBWo...',
      '...oWBBWWoDDDDoWWBBWo...',
      '...oWWWWWoDDdDoWWWWWo...',
      '...oWWWWWoDDDDoWWWWWo...',
      '..oooooooooooooooooooo..',
      '........................',
      '........................',
    ],
    palette: { o: '#5c3648', R: '#d9789c', r: '#f5a6c3', W: '#fff9fc', Y: '#ffd966', B: '#8ec9f7', D: '#a86b4c', d: '#d4946e' },
  },
}

export function PixelEmblem({ emblem = 'none', size = 24 }) {
  if (!emblem || emblem === 'none') return null
  const sprite = EMBLEM_SPRITES[emblem]
  if (!sprite) return null
  return (
    <Sprite
      art={sprite.art}
      palette={sprite.palette}
      className="pixel-emblem-svg"
      width={size}
      height={size}
    />
  )
}

const CALENDAR_ART = [
  '....oo....oo....',
  '...oHoo..oHoo...',
  '.oooPPooooPPooo.',
  'oPPPPPPPPPPPPPPo',
  'oPPPPPPPPPPPPPPo',
  'oooooooooooooooo',
  'oWWWWWWWWWWWWWWo',
  'oWWSSWWSSWWSSWWo',
  'oWWWWWWWWWWWWWWo',
  'oWWSSWWAAWWSSWWo',
  'oWWWWWWWWWWWWWWo',
  'oWWSSWWSSWWSSWWo',
  'oWWWWWWWWWWWWWWo',
  'oLLLLLLLLLLLLLLo',
  '.oooooooooooooo.',
  '................',
]

export function PixelCalendar({ size = 22 }) {
  return (
    <Sprite
      art={CALENDAR_ART}
      palette={{
        o: 'var(--edge)',
        H: 'var(--window)',
        P: 'var(--pink)',
        W: 'var(--window)',
        S: 'var(--soft)',
        L: 'var(--soft)',
        A: 'var(--pink)',
      }}
      className="study-cal-icon"
      width={size}
      height={size}
    />
  )
}

const MOOD_SPRITES = {
  none: {
    art: [
      '................',
      '................',
      '.....oo..oo.....',
      '...oo......oo...',
      '..o..........o..',
      '..o..........o..',
      '................',
      '....oo.oo.oo....',
      '................',
      '..o..........o..',
      '..o..........o..',
      '...oo......oo...',
      '.....oo..oo.....',
      '................',
      '................',
      '................',
    ],
    palette: { o: 'var(--muted)' },
  },
  cozy: {
    art: [
      '................',
      '.....s...s......',
      '....s...s.......',
      '.....s...s......',
      '................',
      '..oooooooooo....',
      '.oWWWWWWWWWWo...',
      '.oPPPPPPPPPPooo.',
      '.oPWWPPPPPPPo..o',
      '.oPWPPPPPPPPo..o',
      '.oPPPPPPPPPPooo.',
      '.oPPPddddPPPo...',
      '..oPPddddPPo....',
      '...oooooooo.....',
      '.oooooooooooo...',
      '................',
    ],
    palette: { o: '#8a4665', P: '#ff9ec4', d: '#e0729f', W: '#fff5fa', s: '#f0b6ce' },
  },
  inspired: {
    art: [
      '................',
      '.......oo.......',
      '......oWYo......',
      '..s...oWYo......',
      '.sss.oWYYYo.....',
      '..s..oWYYYo.....',
      '....oWYYYYYo....',
      '.oooWYYYYYYYooo.',
      '.oWYYYYWWYYYYYo.',
      '.oooYYYYYYYYooo.',
      '....oYYYYYYo.s..',
      '.....oYYYYo.sss.',
      '.....oYYYYo..s..',
      '......oYYo......',
      '.......oo.......',
      '................',
    ],
    palette: { o: '#a6741e', Y: '#ffd966', W: '#fffbe0', s: '#ff9ec4' },
  },
  grateful: {
    art: [
      '................',
      '.............s..',
      '...oooo..oooo...',
      '..oPPPo..oPPPo..',
      '.oPWWPPooPPPPdo.',
      '.oPWPPPPPPPPPdo.',
      '.oPPPPPPPPPPPdo.',
      '.oPPPPPPPPPPddo.',
      '..oPPPPPPPPddo..',
      '...oPPPPPPddo...',
      '....oPPPPddo....',
      '.....oPPddo.....',
      '......oddo......',
      '.......oo.......',
      '................',
      '................',
    ],
    palette: { o: '#a63f69', P: '#ff87b5', d: '#e35c91', W: '#fff5fa', s: '#ffe07d' },
  },
  calm: {
    art: [
      '................',
      '................',
      '................',
      '......oooo......',
      '....ooWWWWoo....',
      '...oWWWWWWWWo...',
      '..oWWWWWWWWWWo..',
      '.oWWWWWWWWWWWWo.',
      'oWWWWWWWWWWWWWWo',
      'oWWWWWWWWWWWWWWo',
      'oWWbbbbbbbbbbWWo',
      '.ooWWbbbbbbWWoo.',
      '...oooooooooo...',
      '................',
      '................',
      '................',
    ],
    palette: { o: '#5d84b0', W: '#ffffff', b: '#cfe6ff' },
  },
  focused: {
    art: [
      '................',
      '........oooo....',
      '.......oWYYo....',
      '......oWYYo.....',
      '.....oWYYYo.....',
      '....oWYYYYo.....',
      '...oWYYYYYoooo..',
      '..oWYYYYYYYYYYo.',
      '..oooooooYYYYo..',
      '........oYYYo...',
      '.......oYYYo....',
      '......oYYGo.....',
      '.....oYYGo......',
      '.....oGGo.......',
      '.....ooo........',
      '................',
    ],
    palette: { o: '#996215', Y: '#ffd859', W: '#fffbe0', G: '#eb9d2f' },
  },
  peaceful: {
    art: [
      '................',
      '......oooo......',
      '.....oPWWPo.....',
      '..oooPPPPPpooo..',
      '.oPWWPoppoPPWPo.',
      '.oPPPPoYYoPPPPo.',
      '..oPPoYWWYoPPo..',
      '..ooPoYWWYoPoo..',
      '...oPPoYYoPPo...',
      '..oPPPPooPPPPo..',
      '..oPPooGGooPPo..',
      '...oo.oGgo.oo...',
      '...oooGggGooo...',
      '...oGGGggGGGo...',
      '....oooooooo....',
      '................',
    ],
    palette: { o: '#9e5375', P: '#ffb3d1', p: '#ff8bb9', W: '#fff5fa', Y: '#ffe07d', G: '#6ec78c', g: '#a8ebb9' },
  },
  hopeful: {
    art: [
      '................',
      '.......YY.......',
      '..G....WW....G..',
      '...Y........Y...',
      '......oooo......',
      '....ooWYYYoo....',
      '...oWWYYYYYYo...',
      '..oWYYYYYYYYGo..',
      'Y.oYYYYYYYYGGo.Y',
      '..oYYYYYYYYGGo..',
      '.oooooooooooooo.',
      '.oPPPPPPPPPPPPo.',
      '..oSSSSSSSSSSo..',
      '...oooooooooo...',
      '................',
      '................',
    ],
    palette: { o: '#9e6224', Y: '#ffd866', W: '#fff9d6', G: '#f5a642', P: '#ffc2d9', S: '#f094b8' },
  },
  nostalgic: {
    art: [
      '................',
      '.....oooo.......',
      '...ooWWPPo..s...',
      '..oWWPPPo..sss..',
      '.oWWPPPo....s...',
      '.oWPPPo.........',
      '.oPPPo.....s....',
      '.oPPPo..........',
      '.oPPPo..........',
      '.oPPSSo.........',
      '.oPPSSSo...oo...',
      '..oPPSSSSooPo...',
      '...oPPSSSSPo....',
      '....ooSSSSo.....',
      '......oooo......',
      '................',
    ],
    palette: { o: '#684a8c', W: '#f3ebff', P: '#c9a6f5', S: '#9d76d4', s: '#ffe07d' },
  },
  tired: {
    art: [
      '................',
      '........ooooooo.',
      '........oWWWWWoo',
      '........ooooWPo.',
      '...........oPo..',
      '.oooooooo.oPPoo.',
      '.oWWWWWWo.oPPPo.',
      '.oooooWPo.ooooo.',
      '....oWPo........',
      '...oWPo.........',
      '..oWPo..........',
      '.oWPPoooo.......',
      '.oPPPPPPo.......',
      '.oooooooo.......',
      '................',
      '................',
    ],
    palette: { o: '#555c94', W: '#e8ecff', P: '#a8b4f0' },
  },
  lonely: {
    art: [
      '................',
      '.....ooooo......',
      '...ooWWWWWoo....',
      '..oWWWWWWWWWoo..',
      '.oWWWWWWWWWWWWo.',
      '.oWWbbbbbbbbWWo.',
      '..oooooooooooo..',
      '................',
      '....o......o....',
      '...oBo....oBo...',
      '...oBo....oBo...',
      '....o..o...o....',
      '......oBo.......',
      '......oBo.......',
      '.......o........',
      '................',
    ],
    palette: { o: '#4e6c94', W: '#e6effa', b: '#b3cde8', B: '#7eb7f2' },
  },
  worried: {
    art: [
      '................',
      '.......oo.......',
      '......oBBo......',
      '.....oBWBBo.....',
      '.....oBWWBo.....',
      '....oBWWBBBo....',
      '....oBWBBBBo....',
      '...oBBBBBBBBo...',
      '...oBBBBBBBBo...',
      '...oBBBBBBBBo...',
      '...oBBBBBBddo...',
      '....oBBBBddo....',
      '.....oBBddo.....',
      '......oooo......',
      '................',
      '................',
    ],
    palette: { o: '#3b6496', B: '#82c4fa', W: '#edf7ff', d: '#589ee0' },
  },
  scared: {
    art: [
      '................',
      '......oooo......',
      '..s..oWLLWo..s..',
      '.s...oWLLWo...s.',
      '.....oWLLWo.....',
      '..s..oWLLWo..s..',
      '.....oWLLWo.....',
      '......oLLo......',
      '.s....oLLo....s.',
      '......oooo......',
      '................',
      '......oooo......',
      '.....oWLLWo.....',
      '.....oLLLLo.....',
      '......oooo......',
      '................',
    ],
    palette: { o: '#4e4885', L: '#b8b0f7', W: '#f2f0ff', s: '#89c4fa' },
  },
  frustrated: {
    art: [
      '................',
      '....oo....oo....',
      '...oPPooooPPo...',
      '.ooPddPPPPddPoo.',
      'oPPdWWddWWddPPPo',
      'oPddoWddoWdddPPo',
      '.oPddWdddWddPPo.',
      'oPPddoWddoWddPPo',
      'oPddddWdddWdddPo',
      '.oPddoWddoWddPo.',
      'oPPdddWWddWWdPPo',
      '.oPddPPPPPPddPo.',
      '..ooPddddddPoo..',
      '....ooPPPPoo....',
      '......oooo......',
      '................',
    ],
    palette: { o: '#572238', P: '#e87ca0', d: '#b8466c', W: '#ffe07d' },
  },
  overwhelmed: {
    art: [
      '................',
      '....oooooooo....',
      '..ooPPPPPPPPoo..',
      '.oPPooooooooPPo.',
      '.oPo........oPPo',
      'oPPo..ooooo..oPo',
      'oPo..oPPPPPo.oPo',
      'oPo.oPo...oPoPPo',
      'oPo.oPoPP.oPoPo.',
      'oPPo.oPoooPPoPo.',
      '.oPPo.ooPPPoPo..',
      '..oPPo..oooPPo..',
      '...ooPPooooPPo..',
      '.....ooPPPPoo...',
      '.......oooo.....',
      '................',
    ],
    palette: { o: '#5b397a', P: '#d49ef5' },
  },
  angry: {
    art: [
      '................',
      '....ooo..ooo....',
      '....oWo..oWo....',
      '....oRo..oRo....',
      '.ooooRo..oRoooo.',
      '.oWRRRo..oRRRWo.',
      '.ooooo....ooooo.',
      '................',
      '................',
      '.ooooo....ooooo.',
      '.oWRRRo..oRRRWo.',
      '.ooooRo..oRoooo.',
      '....oRo..oRo....',
      '....odo..odo....',
      '....ooo..ooo....',
      '................',
    ],
    palette: { o: '#7a1929', R: '#f24b64', W: '#ffb3bf', d: '#c92842' },
  },
}

export function PixelMoodIcon({ mood = 'none', size = 16 }) {
  const sprite = MOOD_SPRITES[mood] ?? MOOD_SPRITES.none
  return (
    <Sprite
      art={sprite.art}
      palette={sprite.palette}
      className="pixel-mood-svg"
      width={size}
      height={size}
    />
  )
}
