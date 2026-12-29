import {
  PAGE_DECOR_COLOR_PRESETS,
  PAGE_DECOR_PLACEMENTS,
  PAGE_DECOR_STYLES,
  normalizePageDecorColor,
  normalizePageDecorOpacity,
  normalizePageDecorPlacement,
  normalizePageDecorStyle,
} from './storage.js'

/**
 * Pure scalable inline SVG ornament definitions (transparent background, currentColor).
 * - corner: viewBox="0 0 120 120" authored for Top-Left, mirrored via transform for other corners
 * - edge: viewBox="0 0 280 42" authored for Top-Center, mirrored vertically for Bottom-Center
 * - rule: border-line style used to join corners/edges when placement === 'full'
 */
export const PAGE_DECOR_ART = {
  /* 1. Classic Filigree — vintage engraved calligraphic scrollwork & pointed leaves (Ref 1: #1, #3, #8) */
  'classic-filigree': {
    rule: 'double',
    corner: `
      <g fill="currentColor">
        <!-- Bold corner C-spiral with smooth calligraphic thick-to-thin ribbon taper (Ref 1 #1 & #3) -->
        <path d="M 10 38 C 7 18, 17 7, 33 8 C 46 9, 52 20, 46 31 C 40 41, 27 42, 21 34 C 17 28, 20 20, 26 18 C 32 17, 36 21, 34 26 C 32 29, 28 29, 27 26 C 28 27, 31 27, 31 24 C 31 21, 27 20, 24 23 C 22 27, 25 34, 32 34 C 39 34, 43 26, 40 19 C 36 12, 26 11, 18 16 C 12 20, 11 29, 13 38 Z" />

        <!-- Top sweeping calligraphic vine rising cleanly into one ornate outer S-scroll finial -->
        <path d="M 44 26 C 55 26, 65 21, 74 14 C 84 7, 98 6, 108 11 C 115 15, 116 23, 111 28 C 106 32, 98 31, 96 25 C 94 21, 98 17, 102 18 C 105 18, 106 21, 104 24 C 103 25, 100 25, 100 22 C 101 24, 103 23, 103 21 C 102 19, 99 19, 98 22 C 98 26, 103 28, 107 26 C 112 23, 111 16, 105 13 C 96 10, 84 12, 74 19 C 65 25, 55 29, 43 29 Z" />

        <!-- Left sweeping calligraphic vine descending into graceful curled loop & bold sweeping leaf-tail (Ref 1 #1/#3) -->
        <path d="M 26 44 C 26 55, 21 65, 14 74 C 7 84, 6 98, 12 109 C 15 114, 19 116, 22 118 C 17 112, 13 104, 13 94 C 13 85, 17 77, 23 69 C 28 62, 30 53, 29 43 Z" />
        <!-- Left inner tucked curling scroll (clean negative space, Ref 1 #1 bottom-left) -->
        <path d="M 14 82 C 20 80, 28 84, 29 92 C 30 99, 24 105, 18 103 C 14 101, 13 96, 17 94 C 20 93, 23 95, 22 98 C 21 99, 19 99, 19 97 C 20 98, 21 97, 21 96 C 20 95, 18 95, 17 97 C 16 99, 19 101, 22 100 C 26 98, 27 92, 24 88 C 21 84, 16 83, 13 84 Z" />

        <!-- Top counter-spiral nestled cleanly above the main arch (Ref 1 #1) -->
        <path d="M 49 23 C 51 14, 59 8, 67 10 C 73 12, 74 18, 70 21 C 67 23, 62 22, 62 18 C 62 15, 65 14, 67 16 C 66 16, 64 17, 65 19 C 67 20, 70 18, 69 15 C 68 12, 62 11, 58 14 C 54 17, 52 21, 51 24 Z" />

        <!-- Left counter-spiral mirrored cleanly -->
        <path d="M 23 49 C 14 51, 8 59, 10 67 C 12 73, 18 74, 21 70 C 23 67, 22 62, 18 62 C 15 62, 14 65, 16 67 C 16 66, 17 64, 19 65 C 20 67, 18 70, 15 69 C 12 68, 11 62, 14 58 C 17 54, 21 52, 24 51 Z" />

        <!-- Single clean inner elbow curl nestled below arch with crisp airy negative space (Ref 1 #1) -->
        <path d="M 45 29 C 52 30, 58 36, 56 43 C 54 49, 47 50, 43 46 C 40 43, 42 38, 46 38 C 48 38, 50 40, 48 42 C 49 41, 48 39, 46 40 C 44 41, 45 45, 48 45 C 52 45, 54 40, 51 36 C 49 33, 46 31, 43 31 Z" />

        <!-- Sharp pointed vintage botanical leaves sprouting cleanly along top & left vines -->
        <path d="M 76 14 C 80 7, 87 5, 92 7 C 87 10, 82 14, 77 16 Z" />
        <path d="M 72 20 C 79 25, 87 28, 94 27 C 88 22, 82 19, 74 18 Z" />
        <path d="M 85 16 C 89 21, 94 24, 98 25 C 94 20, 90 17, 86 15 Z" />
        <path d="M 24 55 C 30 60, 34 67, 34 74 C 29 69, 25 63, 23 57 Z" />
        <path d="M 15 76 C 8 80, 6 86, 7 91 C 10 86, 14 82, 16 78 Z" />
        <path d="M 20 67 C 25 73, 27 79, 26 84 C 23 79, 20 74, 18 69 Z" />

        <!-- Corner outer tapering flicks -->
        <path d="M 10 38 C 6 44, 6 50, 10 54 C 10 49, 11 44, 13 39 Z" />
        <path d="M 38 10 C 44 6, 50 6, 54 10 C 49 10, 44 11, 39 13 Z" />

        <!-- Crisp center spiral bud -->
        <circle cx="29" cy="25" r="2.1" />
      </g>
    `,
    edge: `
      <g fill="currentColor">
        <!-- Central Victorian diamond-leaf medallion -->
        <path d="M 140 7 C 143 13, 145 17, 148 20 C 145 23, 143 27, 140 33 C 137 27, 135 23, 132 20 C 135 17, 137 13, 140 7 Z" />
        <path d="M 134 19 C 126 13, 118 12, 112 16 C 118 17, 125 19, 133 21 Z" />
        <path d="M 146 19 C 154 13, 162 12, 168 16 C 162 17, 155 19, 147 21 Z" />

        <!-- Left calligraphic sweeping S-scroll ribbon -->
        <path d="M 134 21 C 122 29, 106 31, 93 23 C 81 15, 65 13, 50 18 C 36 23, 21 24, 12 17 C 8 13, 10 7, 16 7 C 21 7, 23 11, 20 15 C 18 17, 15 16, 15 13 C 16 14, 18 14, 18 12 C 18 10, 15 9, 13 11 C 11 14, 15 19, 23 20 C 35 21, 47 16, 61 13 C 75 10, 88 14, 99 22 C 109 28, 122 27, 132 20 Z" />
        <!-- Right calligraphic sweeping S-scroll ribbon -->
        <path d="M 146 21 C 158 29, 174 31, 187 23 C 199 15, 215 13, 230 18 C 244 23, 259 24, 268 17 C 272 13, 270 7, 264 7 C 259 7, 257 11, 260 15 C 262 17, 265 16, 265 13 C 264 14, 262 14, 262 12 C 262 10, 265 9, 267 11 C 269 14, 265 19, 257 20 C 245 21, 233 16, 219 13 C 205 10, 192 14, 181 22 C 171 28, 158 27, 148 20 Z" />

        <!-- Inner tucked reverse spirals -->
        <path d="M 102 22 C 100 13, 106 7, 114 9 C 119 10, 120 15, 116 18 C 113 19, 109 18, 110 15 C 111 16, 114 16, 114 14 C 114 11, 110 10, 107 12 C 104 14, 104 19, 105 22 Z" />
        <path d="M 178 22 C 180 13, 174 7, 166 9 C 161 10, 160 15, 164 18 C 167 19, 171 18, 170 15 C 169 16, 166 16, 166 14 C 166 11, 170 10, 173 12 C 176 14, 176 19, 175 22 Z" />

        <!-- Outer pointed botanical leaves -->
        <path d="M 78 15 C 73 9, 65 8, 59 10 C 65 13, 71 15, 77 16 Z" />
        <path d="M 202 15 C 207 9, 215 8, 221 10 C 215 13, 209 15, 203 16 Z" />
        <path d="M 55 18 C 49 24, 41 27, 34 26 C 41 22, 47 19, 54 17 Z" />
        <path d="M 225 18 C 231 24, 239 27, 246 26 C 239 22, 233 19, 226 17 Z" />
        <path d="M 94 24 C 89 31, 81 33, 75 31 C 81 28, 87 25, 92 23 Z" />
        <path d="M 186 24 C 191 31, 199 33, 205 31 C 199 28, 193 25, 188 23 Z" />

        <circle cx="140" cy="37" r="1.4" />
      </g>
    `,
  },

  /* 2. Framed Scroll — crisp notched double-line borders + clean open curling inner scroll (Ref 1: #5 & #2) */
  'framed-scroll': {
    rule: 'double',
    corner: `
      <g fill="currentColor">
        <!-- Crisp outer notched border rails meeting at beveled Victorian diamond corner cap (Ref 1 #5 exact frame) -->
        <path d="M 13 6 L 26 11 L 114 11 L 114 14 L 24 14 L 14 19 L 19 14 L 14 24 L 14 114 L 11 114 L 11 26 L 6 13 L 13 6 Z" />

        <!-- Inner parallel notched bracket rails with graceful petite spiral end-hooks (Ref 1 #5) -->
        <path d="M 60 19 L 106 19 L 106 21 L 94 21 L 85 27 L 76 21 L 60 21 Z" />
        <path d="M 19 60 L 19 106 L 21 106 L 21 94 L 27 85 L 21 76 L 21 60 Z" />

        <!-- Petite spiral hooks tucking cleanly at the ends of the inner rails -->
        <path d="M 103 20 C 109 20, 113 24, 111 29 C 109 32, 104 32, 103 28 C 102 26, 104 24, 106 25 C 106 26, 105 27, 106 28 C 107 29, 109 28, 109 26 C 109 23, 106 21, 102 21 Z" />
        <path d="M 20 103 C 20 109, 24 113, 29 111 C 32 109, 32 104, 28 103 C 26 102, 24 104, 25 106 C 26 106, 27 105, 28 106 C 29 107, 28 109, 26 109 C 23 109, 21 106, 21 102 Z" />

        <!-- Clean, airy inner corner arch & open separated curling scrolls (Ref 1 #5 — zero clumping!) -->
        <path d="M 21 55 C 21 38, 35 21, 55 21 C 59 21, 61 23, 60 25 C 40 24, 24 40, 24 58 C 23 58, 21 57, 21 55 Z" />

        <!-- Graceful outer sweeping S-curve from bottom-left rail curving out to center and up to top rail (Ref 1 #5) -->
        <path d="M 22 62 C 33 65, 45 58, 49 46 C 53 34, 57 25, 65 23 C 70 22, 74 26, 72 31 C 70 35, 65 36, 62 32 C 61 30, 62 27, 65 27 C 67 27, 68 29, 67 31 C 68 30, 68 27, 66 26 C 63 25, 58 28, 55 36 C 51 47, 45 60, 32 64 C 27 65, 24 64, 22 62 Z" />

        <!-- Clean tucked inner curl inside the arch (Ref 1 #5 upper-left inner spiral) -->
        <path d="M 48 44 C 46 37, 39 33, 33 36 C 28 38, 28 45, 33 47 C 37 49, 41 46, 40 42 C 39 40, 36 39, 35 41 C 36 41, 37 42, 37 43 C 36 45, 33 45, 32 43 C 31 40, 33 37, 37 37 C 41 37, 44 41, 46 46 Z" />

        <!-- Clean lower-right open curling scroll branching cleanly off the center elbow (Ref 1 #5) -->
        <path d="M 49 47 C 57 42, 68 44, 70 52 C 72 59, 66 66, 59 64 C 54 63, 52 57, 56 54 C 59 52, 63 54, 62 58 C 61 60, 58 60, 58 58 C 59 58, 60 57, 59 56 C 58 55, 56 56, 56 58 C 56 61, 60 62, 63 60 C 67 57, 67 50, 62 47 C 58 45, 52 46, 48 49 Z" />

        <!-- Small crisp curl tucking near the vertical rail (Ref 1 #5) -->
        <path d="M 22 57 C 27 56, 30 52, 28 48 C 26 45, 22 46, 22 49 C 22 51, 24 52, 25 50 C 24 50, 24 49, 25 48 C 26 48, 27 50, 26 52 C 25 54, 23 55, 21 56 Z" />
      </g>
    `,
    edge: `
      <g fill="currentColor">
        <!-- Crisp notched outer top bars flanking the central palmette -->
        <path d="M 10 11 L 106 11 L 116 14 L 106 14 L 10 14 Z" />
        <path d="M 270 11 L 174 11 L 164 14 L 174 14 L 270 14 Z" />
        <!-- Inner parallel bracket rails with Victorian diamond swell notches -->
        <path d="M 24 18 L 102 18 L 102 20 L 70 20 L 62 24 L 54 20 L 24 20 Z" />
        <path d="M 256 18 L 178 18 L 178 20 L 210 20 L 218 24 L 226 20 L 256 20 Z" />

        <!-- Symmetrical central 5-petal Victorian palmette fan -->
        <path d="M 140 16 C 143 22, 144 29, 140 35 C 136 29, 137 22, 140 16 Z" />
        <path d="M 138 16 C 133 21, 129 27, 129 32 C 134 30, 138 24, 138 16 Z" />
        <path d="M 142 16 C 147 21, 151 27, 151 32 C 146 30, 142 24, 142 16 Z" />
        <path d="M 136 16 C 129 17, 122 20, 119 25 C 125 25, 131 22, 136 16 Z" />
        <path d="M 144 16 C 151 17, 158 20, 161 25 C 155 25, 149 22, 144 16 Z" />
        <circle cx="140" cy="12" r="2.2" />

        <!-- Curling bracket scrolls framing the palmette -->
        <path d="M 102 19 C 110 19, 116 23, 115 29 C 114 33, 109 34, 106 31 C 104 29, 105 26, 108 26 C 110 26, 111 28, 109 29 C 111 30, 113 28, 112 25 C 111 22, 106 20, 102 20 Z" />
        <path d="M 178 19 C 170 19, 164 23, 165 29 C 166 33, 171 34, 174 31 C 176 29, 175 26, 172 26 C 170 26, 169 28, 171 29 C 169 30, 167 28, 168 25 C 169 22, 174 20, 178 20 Z" />

        <!-- Outer end-cap spiral hooks -->
        <path d="M 24 19 C 18 19, 14 23, 16 27 C 18 30, 22 29, 23 26 C 23 25, 22 24, 20 24 C 21 25, 21 27, 19 27 C 17 27, 17 24, 19 22 C 20 21, 22 20, 25 20 Z" />
        <path d="M 256 19 C 262 19, 266 23, 264 27 C 262 30, 258 29, 257 26 C 257 25, 258 24, 260 24 C 259 25, 259 27, 261 27 C 263 27, 263 24, 261 22 C 260 21, 258 20, 255 20 Z" />
      </g>
    `,
  },

  /* 3. Gothic Thorns — razor-fine spiky dark-fantasy cybersigilism tendrils & ornate needle cross-spires (Ref 2) */
  'gothic-thorns': {
    rule: 'single',
    corner: `
      <g fill="currentColor">
        <!-- Main corner razor-thin cross-spire sigil with hollow diamond eye & gothic rib-arches (Ref 2) -->
        <path fill-rule="evenodd" d="M 24 2 L 25.5 21.8 L 56 24 L 25.5 26.2 L 24 56 L 22.5 26.2 L 2 24 L 22.5 21.8 Z M 24 21.7 L 26.3 24 L 24 26.3 L 21.7 24 Z" />
        <path d="M 19 15 C 16 17.5, 16.5 20, 20.5 21 C 18.2 19, 18.2 17.2, 20.5 15.5 Z" />
        <path d="M 29 15 C 32 17.5, 31.5 20, 27.5 21 C 29.8 19, 29.8 17.2, 27.5 15.5 Z" />
        <path d="M 15 19 C 17.5 16, 20 16.5, 21 20.5 C 19 18.2, 17.2 18.2, 15.5 20.5 Z" />
        <path d="M 15 29 C 17.5 32, 20 31.5, 21 27.5 C 19 29.8, 17.2 29.8, 15.5 27.5 Z" />

        <!-- Top arm: lean sinuous dark-fantasy barbed spine + sweeping crescent blades -->
        <path d="M 26 23.6 C 40 21.8, 52 16, 65 18.8 C 77 21.5, 88 25, 100 18.2 C 107 14, 113 10, 117 4 C 111 12.5, 104 19, 95 22.2 C 85 25.5, 75 22.2, 64 19.8 C 52 17.5, 41 23.8, 26 25 Z" />
        <!-- Sweeping fine crescent horn above top arm -->
        <path d="M 45 19.5 C 51 8, 64 4, 76 6.5 C 65 7, 54 11.8, 48 20.6 Z" />
        <!-- Intricate interlocking razor C-barbs along top arm (Ref 2 barbed vine feel) -->
        <path d="M 41 22 C 37 29.5, 42.5 36.5, 49.5 34.5 C 44 33.8, 40.8 29, 43.2 22.2 Z" />
        <path d="M 56 18.5 C 52 26.5, 58 32, 64.5 29.8 C 59.2 29.8, 55.8 26, 58.2 19 Z" />
        <path d="M 69 20 C 74 11.8, 82.5 10.5, 87 15.2 C 81.8 13.5, 76 15.2, 71.8 20.8 Z" />
        <path d="M 76 22 C 73 30, 79 35.5, 85.5 33 C 80 32.5, 76.8 28.5, 78.6 22.2 Z" />
        <path d="M 97 19 C 104 25.5, 112 24, 116.5 18.5 C 110.5 22, 104.5 21.5, 99 17.6 Z" />

        <!-- Ornate tall needle spire tower on top arm with double cross-bars & gothic claws (Ref 2 right spire!) -->
        <path fill-rule="evenodd" d="M 94 2 L 95 16.5 L 114 17.5 L 95 18.5 L 94 42 L 93 18.5 L 74 17.5 L 93 16.5 Z M 94 16 L 95.5 17.5 L 94 19 L 92.5 17.5 Z" />
        <path d="M 83 12.2 L 105 12.2 L 95 13 L 93 13 Z" />
        <path d="M 85 23.2 L 103 23.2 L 95 24 L 93 24 Z" />
        <path d="M 88 11 C 90.5 13.5, 91.5 15, 94 14.5 C 96.5 15, 97.5 13.5, 100 11 C 97.5 14.8, 96 16, 94 15.5 C 92 16, 90.5 14.8, 88 11 Z" />
        <path d="M 87 27 C 90.5 23.8, 92 24.5, 94 27.5 C 96 24.5, 97.5 23.8, 101 27 C 97.5 26, 96 27.2, 94 30 C 92 27.2, 90.5 26, 87 27 Z" />

        <!-- Left arm: lean sinuous barbed spine + sweeping crescent scythes -->
        <path d="M 23.6 26 C 21.8 40, 16 52, 18.8 65 C 21.5 77, 25 88, 18.2 100 C 14 107, 10 113, 4 117 C 12.5 111, 19 104, 22.2 95 C 25.5 85, 22.2 75, 19.8 64 C 17.5 52, 23.8 41, 25 26 Z" />
        <path d="M 19.5 45 C 8 51, 4 64, 6.5 76 C 7 65, 11.8 54, 20.6 48 Z" />
        <path d="M 22 41 C 29.5 37, 36.5 42.5, 34.5 49.5 C 33.8 44, 29 40.8, 22.2 43.2 Z" />
        <path d="M 18.5 56 C 26.5 52, 32 58, 29.8 64.5 C 29.8 59.2, 26 55.8, 19 58.2 Z" />
        <path d="M 20 69 C 11.8 74, 10.5 82.5, 15.2 87 C 13.5 81.8, 15.2 76, 20.8 71.8 Z" />
        <path d="M 22 76 C 30 73, 35.5 79, 33 85.5 C 32.5 80, 28.5 76.8, 22.2 78.6 Z" />
        <path d="M 19 97 C 25.5 104, 24 112, 18.5 116.5 C 22 110.5, 21.5 104.5, 17.6 99 Z" />

        <!-- Ornate needle spire on left arm -->
        <path fill-rule="evenodd" d="M 2 94 L 16.5 93 L 17.5 74 L 18.5 93 L 42 94 L 18.5 95 L 17.5 114 L 16.5 95 Z M 16 94 L 17.5 92.5 L 19 94 L 17.5 95.5 Z" />
        <path d="M 12.2 83 L 12.2 105 L 13 95 L 13 93 Z" />

        <!-- Dramatic razor-thin inner-elbow sweeping crescent arc (Ref 2 inner C-curve) -->
        <path d="M 55 24 C 54 38, 46 49, 34 53.5 C 29.5 55, 26 55, 24 55 C 33.5 52.5, 43.5 45.5, 49 35.5 C 51.5 30.5, 52.8 26.5, 53.5 23.5 Z" />
        <path d="M 42 46.5 C 45.5 53, 51.5 55, 56 52 C 50.5 52, 46.8 49.2, 44 43.8 Z" />

        <!-- Crisp micro 4-point star flecks floating near spines -->
        <path d="M 34 30 L 34.8 33.2 L 38 34 L 34.8 34.8 L 34 38 L 33.2 34.8 L 30 34 L 33.2 33.2 Z" />
        <path d="M 57 38 L 57.7 40.3 L 60 41 L 57.7 41.7 L 57 44 L 56.3 41.7 L 54 41 L 56.3 40.3 Z" />
        <path d="M 41 54 L 41.7 56.3 L 44 57 L 41.7 57.7 L 41 60 L 40.3 57.7 L 38 57 L 40.3 56.3 Z" />
      </g>
    `,
    edge: `
      <g fill="currentColor">
        <!-- Central razor-thin needle cross-spire with hollow eye & double gothic ribs (Ref 2) -->
        <path fill-rule="evenodd" d="M 140 2 L 141.6 17.8 L 170 19.5 L 141.6 21.2 L 140 39 L 138.4 21.2 L 110 19.5 L 138.4 17.8 Z M 140 17.4 L 142.1 19.5 L 140 21.6 L 137.9 19.5 Z" />
        <path d="M 129 12.2 L 151 12.2 L 141 13 L 139 13 Z" />
        <path d="M 130 26.8 L 150 26.8 L 141 26 L 139 26 Z" />
        <path d="M 133 11 C 136 14, 137 15, 140 14.5 C 143 15, 144 14, 147 11 C 144 15, 143 16.5, 140 16 C 137 16.5, 136 15, 133 11 Z" />
        <path d="M 133 28 C 136 25, 137 24, 140 24.5 C 143 24, 144 25, 147 28 C 144 24, 143 22.5, 140 23 C 137 22.5, 136 24, 133 28 Z" />

        <!-- Left lean sinuous barbed vine + razor crescent hooks -->
        <path d="M 135 19.3 C 118 14.5, 102 15.5, 86 20.8 C 69 26.2, 48 23.8, 28 18 C 19 15.5, 11 13.5, 5 11.5 C 13 16, 23 20.5, 35 22.8 C 52 26, 70 27, 87 21.8 C 103 17, 118 16.8, 135 20.5 Z" />
        <path d="M 118 17 C 109 8.5, 96 6.5, 85 11.2 C 95.5 10, 106 12, 114.5 18.5 Z" />
        <path d="M 114 21 C 106 29.5, 93.5 31.5, 84 26.8 C 94.5 27.8, 104 26, 111.5 20 Z" />
        <path d="M 86 20.8 C 78 11.5, 66.5 10.5, 59 16 C 67.5 14, 76 15, 82.5 21.8 Z" />
        <path d="M 62 23.5 C 55 32.5, 44.5 32.5, 38 27 C 45.5 29, 53.5 28, 59.5 22.8 Z" />
        <path d="M 38 19 C 31 11.5, 20.5 11.5, 14 15.2 C 22.5 14, 29.5 15, 35.5 20 Z" />

        <!-- Right lean sinuous barbed vine + razor crescent hooks -->
        <path d="M 145 19.3 C 162 14.5, 178 15.5, 194 20.8 C 211 26.2, 232 23.8, 252 18 C 261 15.5, 269 13.5, 275 11.5 C 267 16, 257 20.5, 245 22.8 C 228 26, 210 27, 193 21.8 C 177 17, 162 16.8, 145 20.5 Z" />
        <path d="M 162 17 C 171 8.5, 184 6.5, 195 11.2 C 184.5 10, 174 12, 165.5 18.5 Z" />
        <path d="M 166 21 C 174 29.5, 186.5 31.5, 196 26.8 C 185.5 27.8, 176 26, 168.5 20 Z" />
        <path d="M 194 20.8 C 202 11.5, 213.5 10.5, 221 16 C 212.5 14, 204 15, 197.5 21.8 Z" />
        <path d="M 218 23.5 C 225 32.5, 235.5 32.5, 242 27 C 234.5 29, 226.5 28, 220.5 22.8 Z" />
        <path d="M 242 19 C 249 11.5, 259.5 11.5, 266 15.2 C 257.5 14, 250.5 15, 244.5 20 Z" />

        <!-- Flanking crisp needle cross-spires with hollow eyes -->
        <path fill-rule="evenodd" d="M 74 6 L 74.9 17.2 L 86 18 L 74.9 18.8 L 74 31 L 73.1 18.8 L 62 18 L 73.1 17.2 Z M 74 16.8 L 75.2 18 L 74 19.2 L 72.8 18 Z" />
        <path fill-rule="evenodd" d="M 206 6 L 206.9 17.2 L 218 18 L 206.9 18.8 L 206 31 L 205.1 18.8 L 194 18 L 205.1 17.2 Z M 206 16.8 L 207.2 18 L 206 19.2 L 204.8 18 Z" />

        <!-- Crisp micro 4-point star flecks -->
        <path d="M 122 10.5 L 122.7 12.8 L 125 13.5 L 122.7 14.2 L 122 16.5 L 121.3 14.2 L 119 13.5 L 121.3 12.8 Z" />
        <path d="M 158 10.5 L 158.7 12.8 L 161 13.5 L 158.7 14.2 L 158 16.5 L 157.3 14.2 L 155 13.5 L 157.3 12.8 Z" />
      </g>
    `,
  },

  /* 4. Coquette Hearts & Sparkles — ultra-delicate open fine-line hearts, ○•○ beads, airy swirls & paired sparkles (Ref 3) */
  'coquette-hearts': {
    rule: 'dotted',
    corner: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Corner open delicate heart nestled neatly near top-left diagonal (Ref 3) -->
        <path d="M 22 31 C 16 25.5, 13 21.5, 14 17.5 C 15 14, 19.5 14, 22 18 C 24.5 14, 29 14, 30 17.5 C 31 21.5, 28 25.5, 22 31 Z" stroke-width="1.25" />
        <path d="M 22 29 C 17.5 24.5, 15.3 21.2, 16 18.2" stroke-width="0.7" opacity="0.65" />

        <!-- Top sweeping fine-line tendril with bead break ○ • ○ & clean open S-curl terminal -->
        <path d="M 24 30 C 30 25, 35 22, 39 20" stroke-width="0.95" />
        <path d="M 53 17.5 C 66 15, 79 16, 94 16 C 102 16, 108 13, 111 10 C 115 8, 116 14, 112 17.5 C 109 20, 105 18.5, 106 15.5" stroke-width="1.05" />
        <!-- Upper curling scroll + airy whip tendril along top -->
        <path d="M 60 16 C 58 8.5, 64.5 5.5, 68.5 9.2 C 71.5 12, 68.5 15.5, 65 14.5" stroke-width="1.1" />
        <path d="M 73 16 C 79 12, 85 8.2, 90 5" stroke-width="0.85" />
        <!-- Lower inner curling tendril under top arm -->
        <path d="M 50 24.5 C 55 29.5, 63 29.5, 65 24.5 C 66 21.5, 63 19.5, 60 21.5" stroke-width="1.05" />
        <!-- Outer delicate downward curl at top right -->
        <path d="M 96 16.5 C 102 18.5, 104 23.5, 100 26.5" stroke-width="0.9" />

        <!-- Left sweeping fine-line tendril with bead break ○ • ○ & clean open S-curl terminal -->
        <path d="M 20 30 C 19.5 34, 18.8 36.8, 18.2 39" stroke-width="0.95" />
        <path d="M 17.5 53 C 15 66, 16 79, 16 94 C 16 102, 13 108, 10 111 C 8 115, 14 116, 17.5 112 C 20 109, 18.5 105, 15.5 106" stroke-width="1.05" />
        <!-- Outer curling scroll + airy whip tendril along left -->
        <path d="M 16 60 C 8.5 58, 5.5 64.5, 9.2 68.5 C 12 71.5, 15.5 68.5, 14.5 65" stroke-width="1.1" />
        <path d="M 16 73 C 12 79, 8.2 85, 5 90" stroke-width="0.85" />
        <!-- Inner curling tendril along left arm -->
        <path d="M 24.5 50 C 29.5 55, 29.5 63, 24.5 65 C 21.5 66, 19.5 63, 21.5 60" stroke-width="1.05" />
        <path d="M 16.5 96 C 18.5 102, 23.5 104, 26.5 100" stroke-width="0.9" />

        <!-- Hanging mini open hearts along top & left arms (Ref 3 charm drops) -->
        <path d="M 86 30 C 83.2 27.5, 81.8 25.5, 82.3 23.8 C 82.8 22.3, 84.8 22.3, 86 24.1 C 87.2 22.3, 89.2 22.3, 89.7 23.8 C 90.2 25.5, 88.8 27.5, 86 30 Z" stroke-width="1.05" />
        <path d="M 30 88 C 27.2 85.5, 25.8 83.5, 26.3 81.8 C 26.8 80.3, 28.8 80.3, 30 82.1 C 31.2 80.3, 33.2 80.3, 33.7 81.8 C 34.2 83.5, 32.8 85.5, 30 88 Z" stroke-width="1.05" />

        <!-- Hollow rings (○) in bead cadences ○ • ○ -->
        <circle cx="42.8" cy="19" r="1.45" stroke-width="0.9" />
        <circle cx="49.8" cy="17.8" r="1.45" stroke-width="0.9" />
        <circle cx="18" cy="42.8" r="1.45" stroke-width="0.9" />
        <circle cx="17.6" cy="49.8" r="1.45" stroke-width="0.9" />
        <circle cx="86" cy="16" r="1.4" stroke-width="0.9" />
        <circle cx="16" cy="86" r="1.4" stroke-width="0.9" />
      </g>
      <g fill="currentColor">
        <!-- Subtle calligraphic inner-cheek swell on corner heart -->
        <path d="M 14.3 17.5 C 15.2 14.5, 19 14.5, 21.6 17.8 C 19.3 15.5, 16.4 15.7, 15.4 18.2 C 14.8 20.5, 16.4 23.5, 21.8 29.8 C 16 24.5, 13.5 21, 14.3 17.5 Z" />
        <!-- Solid center dots in ○ • ○ bead cadences -->
        <circle cx="46.3" cy="18.4" r="1.05" />
        <circle cx="17.8" cy="46.3" r="1.05" />
        <circle cx="86" cy="20" r="1" />
        <circle cx="22" cy="84" r="1" />
        <!-- Micro accent dot clusters beside scrolls -->
        <circle cx="56" cy="10" r="0.95" />
        <circle cx="58.5" cy="7.5" r="0.75" />
        <circle cx="10" cy="56" r="0.95" />
        <circle cx="7.5" cy="58.5" r="0.75" />
        <circle cx="81" cy="10.5" r="0.85" />
        <circle cx="10.5" cy="81" r="0.85" />

        <!-- Hanging fine cross-sparkles above the mini hearts -->
        <path d="M 86 6.5 L 86.7 10.2 L 90 10.9 L 86.7 11.6 L 86 14 L 85.3 11.6 L 82 10.9 L 85.3 10.2 Z" />
        <path d="M 8 86 L 10.4 85.3 L 11.1 82 L 11.8 85.3 L 14.5 86 L 11.8 86.7 L 11.1 90 L 10.4 86.7 Z" />

        <!-- Paired dainty 4-point sparkles in the corner elbow (Ref 3) -->
        <path d="M 42 34 L 43.3 40.7 L 49.5 42 L 43.3 43.3 L 42 50 L 40.7 43.3 L 34.5 42 L 40.7 40.7 Z" />
        <path d="M 52 33 L 52.8 36.7 L 56.5 37.5 L 52.8 38.3 L 52 42 L 51.2 38.3 L 47.5 37.5 L 51.2 36.7 Z" />
        <path d="M 36 48 L 36.8 51.2 L 40 52 L 36.8 52.8 L 36 56 L 35.2 52.8 L 32 52 L 35.2 51.2 Z" />
      </g>
    `,
    edge: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Central delicate open fine-line heart in shallow V-chevron cradle (Ref 3 exact layout) -->
        <path d="M 140 35 C 133.5 29.2, 130.5 25, 131.5 21 C 132.5 17.5, 137.2 17.5, 140 21.8 C 142.8 17.5, 147.5 17.5, 148.5 21 C 149.5 25, 146.5 29.2, 140 35 Z" stroke-width="1.25" />

        <!-- Left gossamer V-wing sweeping outward to smooth S-scroll terminal (with ○•○ break near heart) -->
        <path d="M 140 35 C 135 31.5, 129 27.5, 124 24.5" stroke-width="0.95" />
        <path d="M 111 18.8 C 96 14.5, 81 14, 65 16.5 C 51 18.8, 39 17.5, 30 16.5 C 21 15.6, 14 14.2, 14 10.5 C 14 7, 20 6.5, 24 9.5 C 27 11.8, 26.5 15, 23.5 15.5" stroke-width="1.05" />
        <!-- Left lower inward-curling tendril with ○• break -->
        <path d="M 140 35 C 133 32, 126 29, 118 26.5" stroke-width="0.85" />
        <path d="M 107 24.5 C 97 23.2, 88 25.5, 89 31 C 90 35, 96 36, 98 32.5" stroke-width="1.05" />
        <!-- Left upper curling spiral back toward center -->
        <path d="M 103 16.8 C 95 13, 91 7.5, 96 5.5 C 101 3.8, 106 7.5, 103 11.2" stroke-width="1.15" />
        <!-- Left airy upper whip-tendril & lower inner arch -->
        <path d="M 85 15.5 C 74 13, 64 9.5, 58 4" stroke-width="0.85" />
        <path d="M 86 16 C 77 16, 68 19.5, 66 25" stroke-width="0.9" />
        <!-- Left outer terminal lower curl & tiny sprout -->
        <path d="M 35 17 C 28 19, 25 23.8, 27 27.8" stroke-width="0.9" />
        <path d="M 31 16.2 C 29 14, 28.5 12, 29.8 10.2" stroke-width="0.8" />

        <!-- Right gossamer V-wing (exact mirror of left) -->
        <path d="M 140 35 C 145 31.5, 151 27.5, 156 24.5" stroke-width="0.95" />
        <path d="M 169 18.8 C 184 14.5, 199 14, 215 16.5 C 229 18.8, 241 17.5, 250 16.5 C 259 15.6, 266 14.2, 266 10.5 C 266 7, 260 6.5, 256 9.5 C 253 11.8, 253.5 15, 256.5 15.5" stroke-width="1.05" />
        <path d="M 140 35 C 147 32, 154 29, 162 26.5" stroke-width="0.85" />
        <path d="M 173 24.5 C 183 23.2, 192 25.5, 191 31 C 190 35, 184 36, 182 32.5" stroke-width="1.05" />
        <path d="M 177 16.8 C 185 13, 189 7.5, 184 5.5 C 179 3.8, 174 7.5, 177 11.2" stroke-width="1.15" />
        <path d="M 195 15.5 C 206 13, 216 9.5, 222 4" stroke-width="0.85" />
        <path d="M 194 16 C 203 16, 212 19.5, 214 25" stroke-width="0.9" />
        <path d="M 245 17 C 252 19, 255 23.8, 253 27.8" stroke-width="0.9" />
        <path d="M 249 16.2 C 251 14, 251.5 12, 250.2 10.2" stroke-width="0.8" />

        <!-- Hanging mini open hearts on both sides (Ref 3) -->
        <path d="M 46 32.5 C 43 29.8, 41.6 27.8, 42.1 26 C 42.6 24.5, 44.7 24.5, 46 26.4 C 47.3 24.5, 49.4 24.5, 49.9 26 C 50.4 27.8, 49 29.8, 46 32.5 Z" stroke-width="1.05" />
        <path d="M 234 32.5 C 231 29.8, 229.6 27.8, 230.1 26 C 230.6 24.5, 232.7 24.5, 234 26.4 C 235.3 24.5, 237.4 24.5, 237.9 26 C 238.4 27.8, 237 29.8, 234 32.5 Z" stroke-width="1.05" />

        <!-- Hollow bead rings (○) in ○ • ○ cadences -->
        <circle cx="120.5" cy="22.8" r="1.45" stroke-width="0.9" />
        <circle cx="114.2" cy="19.8" r="1.45" stroke-width="0.9" />
        <circle cx="159.5" cy="22.8" r="1.45" stroke-width="0.9" />
        <circle cx="165.8" cy="19.8" r="1.45" stroke-width="0.9" />
        <circle cx="114.5" cy="25.8" r="1.25" stroke-width="0.85" />
        <circle cx="165.5" cy="25.8" r="1.25" stroke-width="0.85" />
        <circle cx="46" cy="17.8" r="1.45" stroke-width="0.9" />
        <circle cx="234" cy="17.8" r="1.45" stroke-width="0.9" />
      </g>
      <g fill="currentColor">
        <!-- Subtle inner heart cheek calligraphic weight -->
        <path d="M 131.8 21 C 132.7 17.8, 136.8 18, 139.5 21.5 C 137 19.3, 134 19.5, 133.1 21.8 C 132.4 24.4, 134.2 27.6, 139.8 33.8 C 133.8 28.4, 131 24.8, 131.8 21 Z" />
        <path d="M 148.2 21 C 147.3 17.8, 143.2 18, 140.5 21.5 C 143 19.3, 146 19.5, 146.9 21.8 C 147.6 24.4, 145.8 27.6, 140.2 33.8 C 146.2 28.4, 149 24.8, 148.2 21 Z" />

        <!-- Solid dots in ○ • ○ cadences & micro swirl dots -->
        <circle cx="117.3" cy="21.3" r="1.05" />
        <circle cx="162.7" cy="21.3" r="1.05" />
        <circle cx="110.8" cy="25.1" r="0.95" />
        <circle cx="169.2" cy="25.1" r="0.95" />
        <circle cx="46" cy="22" r="1.05" />
        <circle cx="234" cy="22" r="1.05" />
        <circle cx="91.5" cy="9.5" r="0.95" />
        <circle cx="89.2" cy="7.2" r="0.75" />
        <circle cx="89.5" cy="12" r="0.7" />
        <circle cx="188.5" cy="9.5" r="0.95" />
        <circle cx="190.8" cy="7.2" r="0.75" />
        <circle cx="190.5" cy="12" r="0.7" />
        <circle cx="65" cy="10.2" r="0.9" />
        <circle cx="215" cy="10.2" r="0.9" />

        <!-- Fine vertical cross-sparkles directly above both hanging mini hearts -->
        <path d="M 46 6.5 L 46.7 10.6 L 50.2 11.3 L 46.7 12 L 46 15.2 L 45.3 12 L 41.8 11.3 L 45.3 10.6 Z" />
        <path d="M 234 6.5 L 234.7 10.6 L 238.2 11.3 L 234.7 12 L 234 15.2 L 233.3 12 L 229.8 11.3 L 233.3 10.6 Z" />

        <!-- Paired fine-line 4-point sparkles beneath each mid-wing (Ref 3) -->
        <path d="M 83 20.5 L 84.1 26.8 L 89.5 28 L 84.1 29.2 L 83 35.5 L 81.9 29.2 L 76.5 28 L 81.9 26.8 Z" />
        <path d="M 74 26 L 74.8 30 L 78.5 30.8 L 74.8 31.6 L 74 35.6 L 73.2 31.6 L 69.5 30.8 L 73.2 30 Z" />
        <path d="M 197 20.5 L 198.1 26.8 L 203.5 28 L 198.1 29.2 L 197 35.5 L 195.9 29.2 L 190.5 28 L 195.9 26.8 Z" />
        <path d="M 206 26 L 206.8 30 L 210.5 30.8 L 206.8 31.6 L 206 35.6 L 205.2 31.6 L 201.5 30.8 L 205.2 30 Z" />
      </g>
    `,
    edgeBottom: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Upright central open fine-line heart along bottom margin -->
        <path d="M 140 28 C 133.5 22.2, 130.5 18, 131.5 14 C 132.5 10.5, 137.2 10.5, 140 14.8 C 142.8 10.5, 147.5 10.5, 148.5 14 C 149.5 18, 146.5 22.2, 140 28 Z" stroke-width="1.25" />

        <!-- Left upward-cupping gossamer swirl wing with smooth outer S-curl -->
        <path d="M 140 28 C 135 24.5, 129 22, 124 20.5" stroke-width="0.95" />
        <path d="M 111 22.8 C 96 27.2, 81 27.6, 65 25 C 51 22.8, 39 24.2, 30 25.2 C 21 26, 14 27.5, 14 31.2 C 14 34.8, 20 35.2, 24 32.2 C 27 29.8, 26.5 26.8, 23.5 26.2" stroke-width="1.05" />
        <path d="M 140 28 C 133 25.5, 126 23.2, 118 20" stroke-width="0.85" />
        <path d="M 107 17 C 97 18.2, 88 16, 89 10.5 C 90 6.5, 96 5.5, 98 9" stroke-width="1.05" />
        <path d="M 103 25 C 95 29, 91 34.5, 96 36.5 C 101 38.2, 106 34.5, 103 30.8" stroke-width="1.15" />
        <path d="M 85 26.2 C 74 28.8, 64 32.5, 58 38" stroke-width="0.85" />
        <path d="M 86 25.8 C 77 25.8, 68 22.2, 66 16.8" stroke-width="0.9" />
        <path d="M 35 24.8 C 28 22.8, 25 18, 27 14" stroke-width="0.9" />
        <path d="M 31 25.6 C 29 27.8, 28.5 29.8, 29.8 31.6" stroke-width="0.8" />

        <!-- Right upward-cupping gossamer swirl wing with smooth outer S-curl -->
        <path d="M 140 28 C 145 24.5, 151 22, 156 20.5" stroke-width="0.95" />
        <path d="M 169 22.8 C 184 27.2, 199 27.6, 215 25 C 229 22.8, 241 24.2, 250 25.2 C 259 26, 266 27.5, 266 31.2 C 266 34.8, 260 35.2, 256 32.2 C 253 29.8, 253.5 26.8, 256.5 26.2" stroke-width="1.05" />
        <path d="M 140 28 C 147 25.5, 154 23.2, 162 20" stroke-width="0.85" />
        <path d="M 173 17 C 183 18.2, 192 16, 191 10.5 C 190 6.5, 184 5.5, 182 9" stroke-width="1.05" />
        <path d="M 177 25 C 185 29, 189 34.5, 184 36.5 C 179 38.2, 174 34.5, 177 30.8" stroke-width="1.15" />
        <path d="M 195 26.2 C 206 28.8, 216 32.5, 222 38" stroke-width="0.85" />
        <path d="M 194 25.8 C 203 25.8, 212 22.2, 214 16.8" stroke-width="0.9" />
        <path d="M 245 24.8 C 252 22.8, 255 18, 253 14" stroke-width="0.9" />
        <path d="M 249 25.6 C 251 27.8, 251.5 29.8, 250.2 31.6" stroke-width="0.8" />

        <!-- Upright petite open hearts floating above each side vine -->
        <path d="M 46 18 C 43 15.3, 41.6 13.3, 42.1 11.5 C 42.6 10, 44.7 10, 46 11.9 C 47.3 10, 49.4 10, 49.9 11.5 C 50.4 13.3, 49 15.3, 46 18 Z" stroke-width="1.05" />
        <path d="M 234 18 C 231 15.3, 229.6 13.3, 230.1 11.5 C 230.6 10, 232.7 10, 234 11.9 C 235.3 10, 237.4 10, 237.9 11.5 C 238.4 13.3, 237 15.3, 234 18 Z" stroke-width="1.05" />

        <!-- Hollow bead rings (○) -->
        <circle cx="120.5" cy="19.6" r="1.45" stroke-width="0.9" />
        <circle cx="114.2" cy="21.8" r="1.45" stroke-width="0.9" />
        <circle cx="159.5" cy="19.6" r="1.45" stroke-width="0.9" />
        <circle cx="165.8" cy="21.8" r="1.45" stroke-width="0.9" />
        <circle cx="46" cy="24" r="1.45" stroke-width="0.9" />
        <circle cx="234" cy="24" r="1.45" stroke-width="0.9" />
      </g>
      <g fill="currentColor">
        <path d="M 131.8 14 C 132.7 10.8, 136.8 11, 139.5 14.5 C 137 12.3, 134 12.5, 133.1 14.8 C 132.4 17.4, 134.2 20.6, 139.8 26.8 C 133.8 21.4, 131 17.8, 131.8 14 Z" />
        <path d="M 148.2 14 C 147.3 10.8, 143.2 11, 140.5 14.5 C 143 12.3, 146 12.5, 146.9 14.8 C 147.6 17.4, 145.8 20.6, 140.2 26.8 C 146.2 21.4, 149 17.8, 148.2 14 Z" />
        <circle cx="117.3" cy="20.7" r="1.05" />
        <circle cx="162.7" cy="20.7" r="1.05" />
        <circle cx="46" cy="20.4" r="1.05" />
        <circle cx="234" cy="20.4" r="1.05" />
        <circle cx="91.5" cy="32.5" r="0.95" />
        <circle cx="188.5" cy="32.5" r="0.95" />
        <path d="M 46 27 L 46.7 30.2 L 50.2 30.9 L 46.7 31.6 L 46 35.5 L 45.3 31.6 L 41.8 30.9 L 45.3 30.2 Z" />
        <path d="M 234 27 L 234.7 30.2 L 238.2 30.9 L 234.7 31.6 L 234 35.5 L 233.3 31.6 L 229.8 30.9 L 233.3 30.2 Z" />
        <path d="M 83 6.5 L 84.1 12.8 L 89.5 14 L 84.1 15.2 L 83 21.5 L 81.9 15.2 L 76.5 14 L 81.9 12.8 Z" />
        <path d="M 74 6.4 L 74.8 10.4 L 78.5 11.2 L 74.8 12 L 74 16 L 73.2 12 L 69.5 11.2 L 73.2 10.4 Z" />
        <path d="M 197 6.5 L 198.1 12.8 L 203.5 14 L 198.1 15.2 L 197 21.5 L 195.9 15.2 L 190.5 14 L 195.9 12.8 Z" />
        <path d="M 206 6.4 L 206.8 10.4 L 210.5 11.2 L 206.8 12 L 206 16 L 205.2 12 L 201.5 11.2 L 205.2 10.4 Z" />
      </g>
    `,
  },

  /* 5. Celestial Star Chains — hollow-outlined 4-point stars, overlapping beaded swoop chains, 8-pt sparkles & hanging mini 5-pt stars (Ref 4) */
  'celestial-stars': {
    rule: 'dotted',
    corner: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Overlapping double swooping catenary garlands along top (Ref 4 exact drape!) -->
        <path d="M 38 22 C 50 40, 74 36, 94 20" stroke-width="1.05" />
        <path d="M 27 38 C 44 54, 70 42, 91 27" stroke-width="1.05" />

        <!-- Overlapping double swooping catenary garlands down left side -->
        <path d="M 22 38 C 39 50, 36 70, 21 86" stroke-width="1.05" />
        <path d="M 34 32 C 48 48, 40 68, 25 84" stroke-width="0.95" opacity="0.88" />

        <!-- Vertical hanging fine strings dropping from stars & garlands (Ref 4, clean spacing) -->
        <path d="M 22 41 V 62" stroke-width="0.95" />
        <path d="M 48 28 V 74" stroke-width="0.9" />
        <path d="M 76 26 V 54" stroke-width="0.9" />
        <path d="M 96 31 V 47" stroke-width="0.9" />
        <path d="M 33 78 V 93" stroke-width="0.85" />

        <!-- Delicate outlined 5-point mini hanging stars (☆) (zero overlap with 4-pt stars!) -->
        <path d="M 48 75.5 L 49.7 79 L 53.5 79.5 L 50.7 82.1 L 51.4 85.8 L 48 84 L 44.6 85.8 L 45.3 82.1 L 42.5 79.5 L 46.3 79 Z" stroke-width="1.1" />
        <path d="M 96 48.5 L 97.4 51.4 L 100.6 51.8 L 98.3 54 L 98.8 57.1 L 96 55.6 L 93.2 57.1 L 93.7 54 L 91.4 51.8 L 94.6 51.4 Z" stroke-width="1.05" />
        <path d="M 33 94.5 L 34.3 97.2 L 37.2 97.6 L 35.1 99.6 L 35.6 102.5 L 33 101.1 L 30.4 102.5 L 30.9 99.6 L 28.8 97.6 L 31.7 97.2 Z" stroke-width="1.05" />

        <!-- Hollow glossy pearl beads along garlands & strings -->
        <circle cx="59" cy="40" r="2.1" stroke-width="1.05" />
        <circle cx="76" cy="31.5" r="2.1" stroke-width="1.05" />
        <circle cx="48" cy="63" r="2.1" stroke-width="1.05" />
        <circle cx="76" cy="44" r="2" stroke-width="1.05" />
        <circle cx="34" cy="60" r="2" stroke-width="1.05" />

        <!-- 8-point radiant star sparkles along chains & hanging threads (Ref 4) -->
        <path d="M 48 42 V 51 M 43.5 46.5 H 52.5 M 45.2 43.7 L 50.8 49.3 M 50.8 43.7 L 45.2 49.3" stroke-width="0.9" />
        <path d="M 76 31 V 38.5 M 72.2 34.7 H 79.8 M 73.6 32.3 L 78.4 37.1 M 78.4 32.3 L 73.6 37.1" stroke-width="0.85" />
        <path d="M 67 37 V 44 M 63.5 40.5 H 70.5 M 64.7 38.2 L 69.3 42.8 M 69.3 38.2 L 64.7 42.8" stroke-width="0.85" />
        <path d="M 33 70 V 77 M 29.5 73.5 H 36.5 M 30.7 71.2 L 35.3 75.8 M 35.3 71.2 L 30.7 75.8" stroke-width="0.85" />
      </g>
      <g fill="currentColor">
        <!-- Hero hollow-outlined 4-point stars with needle points (Ref 4) -->
        <path fill-rule="evenodd" d="M 22 4 L 24.4 19.2 L 40 22 L 24.4 24.8 L 22 40 L 19.6 24.8 L 4 22 L 19.6 19.2 Z M 22 14.5 L 23.6 20.4 L 29.5 22 L 23.6 23.6 L 22 29.5 L 20.4 23.6 L 14.5 22 L 20.4 20.4 Z" />
        <path fill-rule="evenodd" d="M 96 5 L 97.9 16.2 L 110 18 L 97.9 19.8 L 96 31 L 94.1 19.8 L 82 18 L 94.1 16.2 Z M 96 12.2 L 97.2 16.8 L 101.8 18 L 97.2 19.2 L 96 23.8 L 94.8 19.2 L 90.2 18 L 94.8 16.8 Z" />
        <path fill-rule="evenodd" d="M 18 82 L 19.8 94.1 L 31 96 L 19.8 97.9 L 18 110 L 16.2 97.9 L 5 96 L 16.2 94.1 Z M 18 90.2 L 19.2 94.8 L 23.8 96 L 19.2 97.2 L 18 101.8 L 16.8 97.2 L 12.2 96 L 16.8 94.8 Z" />

        <!-- Sleek vertical teardrop pendulums at bottoms of drop-threads (Ref 4 signature) -->
        <path d="M 22 57 C 22.4 61, 23.8 64.5, 23.6 67 C 23.4 68.8, 20.6 68.8, 20.4 67 C 20.2 64.5, 21.6 61, 22 57 Z" />
        <path d="M 76 50 C 76.4 54, 77.6 57.2, 77.4 59.5 C 77.2 61.1, 74.8 61.1, 74.6 59.5 C 74.4 57.2, 75.6 54, 76 50 Z" />

        <!-- Subtle shaded crescent inside pearl beads + tiny spacer dots (• ○ •) -->
        <path d="M 57.5 40.8 A 1.7 1.7 0 0 0 60.6 40.4 A 2 2 0 0 1 57.5 40.8 Z" />
        <path d="M 46.5 63.7 A 1.6 1.6 0 0 0 49.5 63.3 A 2 2 0 0 1 46.5 63.7 Z" />
        <circle cx="55.5" cy="41.6" r="0.95" />
        <circle cx="62.5" cy="38.2" r="0.95" />
        <circle cx="72.5" cy="33.5" r="0.9" />
        <circle cx="79" cy="29.3" r="0.9" />
        <circle cx="48" cy="59" r="0.95" />
        <circle cx="48" cy="67" r="0.95" />
        <circle cx="76" cy="40.5" r="0.9" />
        <circle cx="76" cy="47.5" r="0.9" />
        <circle cx="34" cy="56.2" r="0.9" />
        <circle cx="34" cy="63.8" r="0.9" />
      </g>
    `,
    edge: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Double overlapping swooping garlands bridging 3 hollow 4-point stars (wider airy drape separation) -->
        <path d="M 32 13 C 62 32, 98 24, 128 13" stroke-width="1" />
        <path d="M 38 15 C 68 20, 102 33, 130 15" stroke-width="0.95" />
        <path d="M 152 13 C 182 24, 218 32, 248 13" stroke-width="1" />
        <path d="M 150 15 C 178 33, 212 20, 242 15" stroke-width="0.95" />

        <!-- Hanging fine vertical strings -->
        <path d="M 80 24 V 31" stroke-width="0.9" />
        <path d="M 200 24 V 31" stroke-width="0.9" />
        <path d="M 140 26 V 33" stroke-width="0.9" />
        <path d="M 106 23 V 32" stroke-width="0.85" />
        <path d="M 174 23 V 32" stroke-width="0.85" />

        <!-- Hanging outlined 5-point mini stars (☆) -->
        <path d="M 80 31.2 L 81.3 33.8 L 84.2 34.2 L 82.1 36.2 L 82.6 39 L 80 37.6 L 77.4 39 L 77.9 36.2 L 75.8 34.2 L 78.7 33.8 Z" stroke-width="1" />
        <path d="M 200 31.2 L 201.3 33.8 L 204.2 34.2 L 202.1 36.2 L 202.6 39 L 200 37.6 L 197.4 39 L 197.9 36.2 L 195.8 34.2 L 198.7 33.8 Z" stroke-width="1" />

        <!-- Glossy pearl beads along the garlands -->
        <circle cx="58" cy="23.5" r="2" stroke-width="1" />
        <circle cx="222" cy="23.5" r="2" stroke-width="1" />
        <circle cx="106" cy="25.5" r="1.9" stroke-width="1" />
        <circle cx="174" cy="25.5" r="1.9" stroke-width="1" />

        <!-- 8-point sparkles where garlands cross -->
        <path d="M 80 18.5 V 25.5 M 76.5 22 H 83.5 M 77.7 19.7 L 82.3 24.3 M 82.3 19.7 L 77.7 24.3" stroke-width="0.85" />
        <path d="M 200 18.5 V 25.5 M 196.5 22 H 203.5 M 197.7 19.7 L 202.3 24.3 M 202.3 19.7 L 197.7 24.3" stroke-width="0.85" />
      </g>
      <g fill="currentColor">
        <!-- 3 Hero hollow-outlined 4-point stars (left, center, right) -->
        <path fill-rule="evenodd" d="M 140 2 L 142 11.4 L 154 13 L 142 14.6 L 140 25 L 138 14.6 L 126 13 L 138 11.4 Z M 140 8 L 141.2 12 L 146 13 L 141.2 14 L 140 18.5 L 138.8 14 L 134 13 L 138.8 12 Z" />
        <path fill-rule="evenodd" d="M 22 4 L 23.6 11.6 L 33 13 L 23.6 14.4 L 22 22 L 20.4 14.4 L 11 13 L 20.4 11.6 Z M 22 9 L 22.9 12.1 L 26.5 13 L 22.9 13.9 L 22 17 L 21.1 13.9 L 17.5 13 L 21.1 12.1 Z" />
        <path fill-rule="evenodd" d="M 258 4 L 259.6 11.6 L 269 13 L 259.6 14.4 L 258 22 L 256.4 14.4 L 247 13 L 256.4 11.6 Z M 258 9 L 258.9 12.1 L 262.5 13 L 258.9 13.9 L 258 17 L 257.1 13.9 L 253.5 13 L 257.1 12.1 Z" />

        <!-- Hanging vertical teardrop pendulums -->
        <path d="M 140 29 C 140.4 33, 141.5 36.2, 141.3 38.4 C 141.1 40, 138.9 40, 138.7 38.4 C 138.5 36.2, 139.6 33, 140 29 Z" />
        <path d="M 106 30 C 106.3 33, 107.2 35.5, 107 37.2 C 106.8 38.5, 105.2 38.5, 105 37.2 C 104.8 35.5, 105.7 33, 106 30 Z" />
        <path d="M 174 30 C 174.3 33, 175.2 35.5, 175 37.2 C 174.8 38.5, 173.2 38.5, 173 37.2 C 172.8 35.5, 173.7 33, 174 30 Z" />

        <!-- Beaded spacer dots flanking pearls -->
        <circle cx="54" cy="22.4" r="0.9" />
        <circle cx="62" cy="24.3" r="0.9" />
        <circle cx="226" cy="22.4" r="0.9" />
        <circle cx="218" cy="24.3" r="0.9" />
        <circle cx="102" cy="24.8" r="0.9" />
        <circle cx="110" cy="24.5" r="0.9" />
        <circle cx="178" cy="24.8" r="0.9" />
        <circle cx="170" cy="24.5" r="0.9" />
      </g>
    `,
  },

  /* 6. Whimsical Vine & Blossom — storybook calligraphic S-vine, concentric 3-ring medallion, dotted trails & 5-petal notched flower (Ref 5) */
  'whimsical-vine': {
    rule: 'dashed',
    corner: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Signature concentric 3-ring storybook medallion in the corner crown (Ref 5) -->
        <circle cx="23" cy="23" r="13.5" stroke-width="2.1" />
        <circle cx="23" cy="23" r="8.8" stroke-width="1.65" />
        <circle cx="23" cy="23" r="4.4" stroke-width="1.5" />

        <!-- Delicate curling fine tendril offshoots (separated cleanly with zero awkward crossover, Ref 5) -->
        <path d="M 46 21 C 51 12, 60 11, 63 17 C 65 21, 61 24.5, 58 23" stroke-width="1.25" />
        <path d="M 21 46 C 12 51, 11 60, 17 63 C 21 65, 24.5 61, 23 58" stroke-width="1.25" />
        <!-- Outer whimsical double-curled tendril pair at top-right & bottom-left (Ref 5 top-right silhouette) -->
        <path d="M 88 18 C 98 23, 108 25, 113 19 C 116 15, 113 9, 108 10 C 105 11, 104 14.5, 107 16" stroke-width="1.2" />
        <path d="M 18 88 C 23 98, 25 108, 19 113 C 15 116, 9 113, 10 108 C 11 105, 14.5 104, 16 107" stroke-width="1.2" />
        <!-- Arching stem carrying the 5-petal blossom in the corner elbow -->
        <path d="M 35 35 C 45 36, 51 41, 53 48" stroke-width="1.25" />
      </g>
      <g fill="currentColor">
        <!-- Bold calligraphic S-curved top vine tapering cleanly into a plump teardrop curl (Ref 5) -->
        <path d="M 34 29 C 47 31, 62 29, 75 20 C 84 14, 94 9, 102 12 C 106 14, 105 19, 101 20 C 98 20, 96 17, 99 15 C 100 14, 101 16, 100 17 C 101 16, 101 14, 99 13 C 94 11, 86 16, 78 24 C 65 34, 49 36, 33 32 Z" />
        <!-- Bold calligraphic S-curved left vine tapering cleanly into a plump teardrop curl -->
        <path d="M 29 34 C 31 47, 29 62, 20 75 C 14 84, 9 94, 12 102 C 14 106, 19 105, 20 101 C 20 98, 17 96, 15 99 C 14 100, 16 101, 17 100 C 16 101, 14 101, 13 99 C 11 94, 16 86, 24 78 C 34 65, 36 49, 32 33 Z" />

        <!-- Plump teardrop bud tips & sharp leaf spurs (Ref 5) -->
        <path d="M 55 24 C 57 22, 60 22, 60 24.8 C 60 27, 57 28, 55 26 Z" />
        <path d="M 24 55 C 22 57, 22 60, 24.8 60 C 27 60, 28 57, 26 55 Z" />
        <path d="M 67 24 C 71 16, 77 12, 82 12 C 78 16, 74 21, 70 25 Z" />
        <path d="M 24 67 C 16 71, 12 77, 12 82 C 16 78, 21 74, 25 70 Z" />
        <path d="M 38 14 C 42 8, 48 7, 52 9 C 47 11, 43 13, 39 16 Z" />
        <path d="M 14 38 C 8 42, 7 48, 9 52 C 11 47, 13 43, 16 39 Z" />

        <!-- Charming 5-petal heart-notched blossom with truly open transparent radial center (Ref 5) -->
        <g transform="translate(56, 56)">
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(72)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(144)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(216)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(288)" />
        </g>

        <!-- Signature arching dotted trails shadowing the medallion, vines & blossom stem (Ref 5) -->
        <circle cx="39" cy="10" r="1.15" />
        <circle cx="44" cy="9" r="1.25" />
        <circle cx="49" cy="9.5" r="1.3" />
        <circle cx="54" cy="11" r="1.2" />
        <circle cx="42" cy="36" r="1.2" />
        <circle cx="48" cy="37.5" r="1.3" />
        <circle cx="54.5" cy="37.5" r="1.3" />
        <circle cx="61" cy="36.2" r="1.25" />
        <circle cx="67.5" cy="34" r="1.2" />
        <circle cx="73.5" cy="31" r="1.15" />
        <circle cx="79" cy="27.8" r="1.05" />
        <circle cx="84" cy="24.5" r="0.95" />

        <circle cx="10" cy="39" r="1.15" />
        <circle cx="9" cy="44" r="1.25" />
        <circle cx="9.5" cy="49" r="1.3" />
        <circle cx="11" cy="54" r="1.2" />
        <circle cx="36" cy="42" r="1.2" />
        <circle cx="37.5" cy="48" r="1.3" />
        <circle cx="37.5" cy="54.5" r="1.3" />
        <circle cx="36.2" cy="61" r="1.25" />
        <circle cx="34" cy="67.5" r="1.2" />
        <circle cx="31" cy="73.5" r="1.15" />
        <circle cx="27.8" cy="79" r="1.05" />
        <circle cx="24.5" cy="84" r="0.95" />
      </g>
    `,
    edge: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Central concentric 3-ring storybook medallion -->
        <circle cx="140" cy="18" r="11.2" stroke-width="2" />
        <circle cx="140" cy="18" r="7.2" stroke-width="1.55" />
        <circle cx="140" cy="18" r="3.4" stroke-width="1.4" />

        <!-- Curling tendril shoots flanking medallion -->
        <path d="M 112 18 C 107 10, 99 9, 96 14 C 94 18, 98 21, 101 19" stroke-width="1.2" />
        <path d="M 168 18 C 173 10, 181 9, 184 14 C 186 18, 182 21, 179 19" stroke-width="1.2" />
        <path d="M 48 22 C 36 27, 23 26, 17 19 C 14 15, 17 9, 22 10 C 26 11, 27 15, 24 17" stroke-width="1.25" />
        <path d="M 232 22 C 244 27, 257 26, 263 19 C 266 15, 263 9, 258 10 C 254 11, 253 15, 256 17" stroke-width="1.25" />
      </g>
      <g fill="currentColor">
        <!-- Left & right bold calligraphic S-curved storybook vines -->
        <path d="M 129 21 C 114 25, 97 23, 82 15 C 67 8, 50 9, 36 16 C 28 20, 22 20, 20 16 C 18 13, 21 9, 25 10 C 28 11, 29 14, 26 16 C 27 14, 26 12, 24 12 C 21 12, 21 15, 24 17 C 28 19, 35 16, 44 12 C 58 6, 73 7, 88 15 C 101 21, 116 23, 129 18 Z" />
        <path d="M 151 21 C 166 25, 183 23, 198 15 C 213 8, 230 9, 244 16 C 252 20, 258 20, 260 16 C 262 13, 259 9, 255 10 C 252 11, 251 14, 254 16 C 253 14, 254 12, 256 12 C 259 12, 259 15, 256 17 C 252 19, 245 16, 236 12 C 222 6, 207 7, 192 15 C 179 21, 164 23, 151 18 Z" />

        <!-- Sharp botanical leaf spurs -->
        <path d="M 70 12 C 65 7, 58 6, 53 8 C 58 10, 64 12, 69 13 Z" />
        <path d="M 210 12 C 215 7, 222 6, 227 8 C 222 10, 216 12, 211 13 Z" />
        <path d="M 118 23 C 113 28, 106 30, 101 28 C 107 26, 112 24, 117 22 Z" />
        <path d="M 162 23 C 167 28, 174 30, 179 28 C 173 26, 168 24, 163 22 Z" />

        <!-- Twin 5-petal heart-notched storybook blossoms with open transparent centers -->
        <g transform="translate(82, 28) scale(0.76)">
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(72)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(144)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(216)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(288)" />
        </g>
        <g transform="translate(198, 28) scale(0.76)">
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(72)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(144)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(216)" />
          <path d="M 0 -2.6 C -2.8 -6.5, -4 -10.5, -1.6 -11.5 C -0.4 -12, 0 -10.4, 0 -9.6 C 0 -10.4, 0.4 -12, 1.6 -11.5 C 4 -10.5, 2.8 -6.5, 0 -2.6 Z" transform="rotate(288)" />
        </g>

        <!-- Curving dotted trails shadowing the vines (Ref 5) -->
        <circle cx="123" cy="27" r="1.1" />
        <circle cx="117" cy="29" r="1.2" />
        <circle cx="110.5" cy="30" r="1.25" />
        <circle cx="104" cy="29.5" r="1.2" />
        <circle cx="97.5" cy="28" r="1.1" />
        <circle cx="67" cy="22" r="1.15" />
        <circle cx="61" cy="20" r="1.2" />
        <circle cx="54.5" cy="19.5" r="1.2" />
        <circle cx="48" cy="20.5" r="1.15" />
        <circle cx="42" cy="22.2" r="1.05" />

        <circle cx="157" cy="27" r="1.1" />
        <circle cx="163" cy="29" r="1.2" />
        <circle cx="169.5" cy="30" r="1.25" />
        <circle cx="176" cy="29.5" r="1.2" />
        <circle cx="182.5" cy="28" r="1.1" />
        <circle cx="213" cy="22" r="1.15" />
        <circle cx="219" cy="20" r="1.2" />
        <circle cx="225.5" cy="19.5" r="1.2" />
        <circle cx="232" cy="20.5" r="1.15" />
        <circle cx="238" cy="22.2" r="1.05" />
      </g>
    `,
  },

  /* 7. Ethereal Fine-Line Frame — wispy brush-tapered corner swirls, thin minimalist margin lines & hollow diamond stars (Ref 6, no text) */
  'ethereal-frame': {
    rule: 'thin',
    corner: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Thin minimalist straight margin lines interrupted cleanly by hollow diamond stars (Ref 6) -->
        <path d="M 10 20 H 74 M 96 20 H 114" stroke-width="0.95" />
        <path d="M 20 10 V 74 M 20 96 V 114" stroke-width="0.95" />

        <!-- Airy circular whisper-loop wrapping softly around the (20,20) corner intersection (Ref 6 top-left) -->
        <path d="M 27.5 14 C 31 19.5, 28 28, 20.8 29 C 14 29.8, 10 23.2, 12 16 C 14 10, 22 9, 28 12" stroke-width="1.05" />
        <path d="M 24 12 C 26 9, 30 7, 33 9" stroke-width="0.85" />

        <!-- Fluid wispy tendrils dancing across the horizontal top axis (Ref 6 top-left arm) -->
        <path d="M 26 20 C 37 19, 44 12, 41 8 C 38 5, 34 7, 36 10" stroke-width="0.95" />
        <path d="M 38 19 C 45 13.5, 53 12.5, 60 16.5" stroke-width="0.85" />
        <path d="M 45 20 C 56 21, 64 27, 61 32 C 58 36, 51 35, 48 31" stroke-width="1" />
        <path d="M 58 26 C 63 29, 68 30, 72 28" stroke-width="0.8" />

        <!-- Smooth layered airy figure-8 wispy swirls dancing down the vertical left axis (Ref 6 left arm) -->
        <path d="M 20 28 C 21 36, 33 41, 33 49 C 33 56, 25 58, 20 53" stroke-width="1.05" />
        <path d="M 20 38 C 12 36, 6.5 42, 7.5 49 C 8.5 55, 16 56, 21 51" stroke-width="0.95" />
        <path d="M 22 49 C 28 54, 26.5 64, 19.5 68.5 C 12.5 73, 10.5 64, 15.5 58.5" stroke-width="1" />
        <path d="M 19 64 C 24 70, 27 77, 23 82 C 19 86, 13.5 83, 13.5 77.5" stroke-width="0.9" />
      </g>
      <g fill="currentColor">
        <!-- Seamless dip-pen brush-belly swells hugging the wispy curves cleanly (no floating gaps) -->
        <path d="M 12 16 C 10.2 22.5, 13.4 28.8, 20.6 29 C 15.6 28, 12.4 22.6, 13.4 16.4 Z" />
        <path d="M 55.5 22.5 C 61.5 25.2, 63.2 29.8, 59.8 33.2 C 61.4 29.6, 59.2 25.6, 54.5 22.8 Z" />
        <path d="M 15.5 58.5 C 11.4 63.5, 11.8 69.8, 17 70 C 13.4 68.4, 13.2 63.6, 16.6 59.2 Z" />
        <path d="M 13.5 38.2 C 8.2 40.5, 6.4 45.2, 7.8 49.6 C 8.2 45.2, 10.4 41.2, 14.8 39 Z" />

        <!-- Crisp hollow 4-point diamond stars interrupting the margin lines (Ref 6 signature!) -->
        <path fill-rule="evenodd" d="M 85 13 L 86.7 18.3 L 92 20 L 86.7 21.7 L 85 27 L 83.3 21.7 L 78 20 L 83.3 18.3 Z M 85 16.4 L 86 19 L 88.6 20 L 86 21 L 85 23.6 L 84 21 L 81.4 20 L 84 19 Z" />
        <path fill-rule="evenodd" d="M 20 78 L 21.7 83.3 L 27 85 L 21.7 86.7 L 20 92 L 18.3 86.7 L 13 85 L 18.3 83.3 Z M 20 81.4 L 21 84 L 23.6 85 L 21 86 L 20 88.6 L 19 86 L 16.4 85 L 19 84 Z" />

        <!-- Delicate outer corner tiny 4-point star tips (top & left ends of axis cross) -->
        <path d="M 20 3.5 L 20.9 7.1 L 24.5 8 L 20.9 8.9 L 20 12.5 L 19.1 8.9 L 15.5 8 L 19.1 7.1 Z" />
        <path d="M 8 15.5 L 8.9 19.1 L 12.5 20 L 8.9 20.9 L 8 24.5 L 7.1 20.9 L 3.5 20 L 7.1 19.1 Z" />

        <!-- Floating ethereal hollow diamond star in inner corner (Ref 6 sparkle) -->
        <path fill-rule="evenodd" d="M 43 37 L 44.8 42.2 L 50 44 L 44.8 45.8 L 43 51 L 41.2 45.8 L 36 44 L 41.2 42.2 Z M 43 40.2 L 44 43 L 46.8 44 L 44 45 L 43 47.8 L 42 45 L 39.2 44 L 42 43 Z" />

        <!-- Pinpoint end diamonds on resumed thin margin lines -->
        <path d="M 114 18.2 L 115.8 20 L 114 21.8 L 112.2 20 Z" />
        <path d="M 20 112.2 L 21.8 114 L 20 115.8 L 18.2 114 Z" />
      </g>
    `,
    edge: `
      <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
        <!-- Minimalist thin hairline margin rule with airy breaks around hollow diamond stars (Ref 6) -->
        <path d="M 10 19 H 68 M 86 19 H 126 M 154 19 H 194 M 212 19 H 270" stroke-width="0.95" />

        <!-- Airy wispy fine-line swirls dancing across the rule around center -->
        <path d="M 94 19 C 106 9.5, 122 9.5, 132 18" stroke-width="1" />
        <path d="M 186 19 C 174 9.5, 158 9.5, 148 18" stroke-width="1" />
        <path d="M 102 19 C 113 29.5, 127 29.5, 134 21" stroke-width="0.95" />
        <path d="M 178 19 C 167 29.5, 153 29.5, 146 21" stroke-width="0.95" />

        <!-- Delicate outer wispy loop-swirls -->
        <path d="M 91 19 C 97 15, 101 9, 97 7 C 93 5, 90 9, 92 12" stroke-width="0.9" />
        <path d="M 189 19 C 183 15, 179 9, 183 7 C 187 5, 190 9, 188 12" stroke-width="0.9" />
        <path d="M 118 25 C 122 31, 130 33, 134 29" stroke-width="0.85" />
        <path d="M 162 25 C 158 31, 150 33, 146 29" stroke-width="0.85" />
      </g>
      <g fill="currentColor">
        <!-- Subtle wispy dip-pen brush swells hugging upper arches -->
        <path d="M 107 12.2 C 114.5 10.2, 122 11, 128 15 C 122 12.4, 114.5 12, 107 13.4 Z" />
        <path d="M 173 12.2 C 165.5 10.2, 158 11, 152 15 C 158 12.4, 165.5 12, 173 13.4 Z" />

        <!-- Central & flanking hollow 4-point diamond stars (Ref 6 signature) -->
        <path fill-rule="evenodd" d="M 140 6 L 142.4 16.6 L 153 19 L 142.4 21.4 L 140 32 L 137.6 21.4 L 127 19 L 137.6 16.6 Z M 140 11.4 L 141.5 17.5 L 147.6 19 L 141.5 20.5 L 140 26.6 L 138.5 20.5 L 132.4 19 L 138.5 17.5 Z" />
        <path fill-rule="evenodd" d="M 77 12.5 L 78.6 17.4 L 83.5 19 L 78.6 20.6 L 77 25.5 L 75.4 20.6 L 70.5 19 L 75.4 17.4 Z M 77 15.8 L 78 18 L 80.2 19 L 78 20 L 77 22.2 L 76 20 L 73.8 19 L 76 18 Z" />
        <path fill-rule="evenodd" d="M 203 12.5 L 204.6 17.4 L 209.5 19 L 204.6 20.6 L 203 25.5 L 201.4 20.6 L 196.5 19 L 201.4 17.4 Z M 203 15.8 L 204 18 L 206.2 19 L 204 20 L 203 22.2 L 202 20 L 199.8 19 L 202 18 Z" />

        <!-- Pinpoint end diamonds on hairline rules -->
        <path d="M 10 17.3 L 11.7 19 L 10 20.7 L 8.3 19 Z" />
        <path d="M 270 17.3 L 271.7 19 L 270 20.7 L 268.3 19 Z" />
      </g>
    `,
  },
}

export function resolveDecorCssColor(colorId) {
  const normalized = normalizePageDecorColor(colorId)
  if (normalized === 'theme') return 'var(--edge)'
  if (normalized === 'ink') return 'var(--sheet-text, var(--ink))'
  return normalized
}

export function resolveDecorExportHex(colorId, { paperTextHex = '#4a2436', themeFallbackHex = '#d989aa' } = {}) {
  const normalized = normalizePageDecorColor(colorId)
  if (normalized === 'ink') return paperTextHex || '#4a2436'
  if (normalized === 'theme') {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      try {
        const val = window.getComputedStyle(document.documentElement).getPropertyValue('--edge').trim()
        if (/^#[0-9a-f]{6}$/i.test(val)) return val
      } catch {
        /* Fallback cleanly outside browser styles. */
      }
    }
    return themeFallbackHex
  }
  return normalized
}

export function getPageDecorLabel(styleId) {
  const found = PAGE_DECOR_STYLES.find((s) => s.id === styleId)
  return found ? found.label : 'None'
}

export function PageDecorPreview({ styleId = 'none', color = 'theme', size = 40 }) {
  const id = normalizePageDecorStyle(styleId)
  const cssColor = resolveDecorCssColor(color)

  if (id === 'none' || !PAGE_DECOR_ART[id]) {
    return (
      <svg
        className="page-decor-preview-svg"
        width={size}
        height={size}
        viewBox="0 0 40 40"
        aria-hidden="true"
      >
        <rect
          x="6"
          y="6"
          width="28"
          height="28"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="3 3"
          opacity="0.65"
        />
        <path
          d="M 14 14 L 26 26 M 26 14 L 14 26"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.75"
        />
      </svg>
    )
  }

  return (
    <svg
      className="page-decor-preview-svg"
      width={size}
      height={size}
      viewBox="0 0 120 120"
      style={{ color: cssColor }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PAGE_DECOR_ART[id].corner }}
    />
  )
}

export function PageDecorControls({
  style = 'none',
  placement = 'corners',
  color = 'theme',
  opacity = 0.65,
  paperTextHex = '',
  onChange,
}) {
  const activeStyle = normalizePageDecorStyle(style)
  const activePlacement = normalizePageDecorPlacement(placement)
  const activeColor = normalizePageDecorColor(color)
  const activeOpacity = normalizePageDecorOpacity(opacity)
  const isCustomHex =
    activeColor.startsWith('#') &&
    !PAGE_DECOR_COLOR_PRESETS.some((preset) => preset.id === activeColor)
  const activeColorLabel =
    PAGE_DECOR_COLOR_PRESETS.find((preset) => preset.id === activeColor)?.label ||
    activeColor.toUpperCase()
  const pickerHexValue = activeColor.startsWith('#') ? activeColor : '#d989aa'

  return (
    <div className="nb-decor-controls">
      <div className="nb-decor-style-grid" role="group" aria-label="Page decor ornament style">
        {PAGE_DECOR_STYLES.map((item) => (
          <button
            key={item.id}
            type="button"
            className="pixel-btn nb-decor-style-btn"
            aria-pressed={activeStyle === item.id}
            title={item.label}
            onClick={() => onChange({ pageDecorStyle: item.id })}
          >
            <span className="nb-decor-style-thumb" aria-hidden="true">
              <PageDecorPreview styleId={item.id} color={activeColor} size={32} />
            </span>
            <span className="nb-decor-style-label">{item.label}</span>
          </button>
        ))}
      </div>

      {activeStyle !== 'none' && (
        <>
          <div className="nb-decor-subsec">
            <span className="muted control-caption">Placement</span>
            <div className="btn-segment nb-decor-placement-seg" role="group" aria-label="Page decor placement">
              {PAGE_DECOR_PLACEMENTS.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  className="pixel-btn"
                  aria-pressed={activePlacement === pl.id}
                  title={pl.label}
                  onClick={() => onChange({ pageDecorPlacement: pl.id })}
                >
                  {pl.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="nb-decor-subsec">
            <span className="muted control-caption">Color · {activeColorLabel}</span>
            <div className="nb-decor-color-row" role="group" aria-label="Page decor color">
              {PAGE_DECOR_COLOR_PRESETS.map((preset) => {
                const bg =
                  preset.id === 'ink' && paperTextHex
                    ? paperTextHex
                    : preset.swatch
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className="nb-decor-swatch-btn"
                    aria-label={preset.label}
                    aria-pressed={activeColor === preset.id}
                    title={preset.label}
                    onClick={() => onChange({ pageDecorColor: preset.id })}
                  >
                    <span className="nb-decor-swatch-chip" style={{ background: bg }} aria-hidden="true" />
                  </button>
                )
              })}
              <label
                className={`pixel-btn mini-btn nb-decor-custom-color${isCustomHex ? ' active' : ''}`}
                title="Pick any custom color"
              >
                <span
                  className="nb-decor-swatch-chip"
                  style={{ background: pickerHexValue }}
                  aria-hidden="true"
                />
                <span>Custom</span>
                <input
                  type="color"
                  className="sr-only"
                  aria-label="Custom page decor color"
                  value={pickerHexValue}
                  onChange={(e) => onChange({ pageDecorColor: e.target.value })}
                />
              </label>
            </div>
          </div>

          <label className="nb-opacity-field nb-decor-opacity">
            <span className="muted">Opacity {Math.round(activeOpacity * 100)}%</span>
            <input
              type="range"
              className="nb-img-range"
              aria-label="Page decor opacity"
              min="0.2"
              max="1"
              step="0.05"
              value={activeOpacity}
              onChange={(e) => onChange({ pageDecorOpacity: Number(e.target.value) })}
            />
          </label>
        </>
      )}
    </div>
  )
}

export function PageDecorOverlay({
  styleId = 'none',
  placement = 'corners',
  color = 'theme',
  opacity = 0.65,
}) {
  const id = normalizePageDecorStyle(styleId)
  if (id === 'none' || !PAGE_DECOR_ART[id]) return null

  const art = PAGE_DECOR_ART[id]
  const mode = normalizePageDecorPlacement(placement)
  const cssColor = resolveDecorCssColor(color)
  const alpha = normalizePageDecorOpacity(opacity)

  const showAllCorners = mode === 'corners' || mode === 'full'
  const showDiagonal = mode === 'diagonal'
  const showEdges = mode === 'edges' || mode === 'full'
  const showFrameRules = mode === 'full'

  return (
    <div
      className={`page-decor-overlay decor-style-${id} decor-mode-${mode}`}
      style={{ color: cssColor, opacity: alpha }}
      aria-hidden="true"
    >
      {showFrameRules && <div className={`page-decor-frame-rule rule-${art.rule}`} />}

      {(showAllCorners || showDiagonal) && (
        <svg
          className="page-decor-corner corner-tl"
          viewBox="0 0 120 120"
          preserveAspectRatio="xMinYMin meet"
          dangerouslySetInnerHTML={{ __html: art.corner }}
        />
      )}

      {showAllCorners && (
        <svg
          className="page-decor-corner corner-tr"
          viewBox="0 0 120 120"
          preserveAspectRatio="xMinYMin meet"
          dangerouslySetInnerHTML={{ __html: art.corner }}
        />
      )}

      {showAllCorners && (
        <svg
          className="page-decor-corner corner-bl"
          viewBox="0 0 120 120"
          preserveAspectRatio="xMinYMin meet"
          dangerouslySetInnerHTML={{ __html: art.corner }}
        />
      )}

      {(showAllCorners || showDiagonal) && (
        <svg
          className="page-decor-corner corner-br"
          viewBox="0 0 120 120"
          preserveAspectRatio="xMinYMin meet"
          dangerouslySetInnerHTML={{ __html: art.corner }}
        />
      )}

      {showEdges && (
        <>
          <svg
            className="page-decor-edge edge-top"
            viewBox="0 0 280 42"
            preserveAspectRatio="xMidYMin meet"
            dangerouslySetInnerHTML={{ __html: art.edge }}
          />
          <svg
            className={`page-decor-edge edge-bottom${art.edgeBottom ? ' edge-bottom-upright' : ''}`}
            viewBox="0 0 280 42"
            preserveAspectRatio="xMidYMax meet"
            dangerouslySetInnerHTML={{ __html: art.edgeBottom || art.edge }}
          />
        </>
      )}
    </div>
  )
}

/**
 * Builds transparent inline SVG strings with resolved hex color for exports (HTML & PDF).
 */
export function buildExportCornerSvg(styleId, hexColor, sheetBgHex = '#fff9fb', transform = '') {
  const art = PAGE_DECOR_ART[styleId]
  if (!art) return ''
  const inner = art.corner
    .replaceAll('currentColor', hexColor)
    .replaceAll('var(--sheet-bg, #fff)', sheetBgHex)
  const gOpen = transform ? `<g transform="${transform}">` : '<g>'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">${gOpen}${inner}</g></svg>`
}

export function buildExportEdgeSvg(styleId, hexColor, sheetBgHex = '#fff9fb', flipY = false) {
  const art = PAGE_DECOR_ART[styleId]
  if (!art) return ''
  const useUprightBottom = flipY && Boolean(art.edgeBottom)
  const rawInner = useUprightBottom ? art.edgeBottom : art.edge
  const inner = rawInner
    .replaceAll('currentColor', hexColor)
    .replaceAll('var(--sheet-bg, #fff)', sheetBgHex)
  const gOpen = flipY && !useUprightBottom ? '<g transform="translate(0,42) scale(1,-1)">' : '<g>'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 42" width="280" height="42">${gOpen}${inner}</g></svg>`
}

export function buildHtmlPageDecorMarkup(decor, hexColor = '#d989aa', sheetBgHex = '#fff9fb') {
  const styleId = normalizePageDecorStyle(decor?.pageDecorStyle)
  if (styleId === 'none' || !PAGE_DECOR_ART[styleId]) return null

  const placement = normalizePageDecorPlacement(decor?.pageDecorPlacement)
  const opacity = normalizePageDecorOpacity(decor?.pageDecorOpacity)
  const art = PAGE_DECOR_ART[styleId]

  const showAllCorners = placement === 'corners' || placement === 'full'
  const showDiagonal = placement === 'diagonal'
  const showEdges = placement === 'edges' || placement === 'full'
  const showFrame = placement === 'full'

  const cornerInner = art.corner
    .replaceAll('var(--sheet-bg, #fff)', sheetBgHex)
  const edgeInner = art.edge
    .replaceAll('var(--sheet-bg, #fff)', sheetBgHex)

  const parts = []
  if (showFrame) {
    parts.push(`<div class="export-decor-frame rule-${art.rule}"></div>`)
  }
  if (showAllCorners || showDiagonal) {
    parts.push(`<svg class="export-decor-corner corner-tl" viewBox="0 0 120 120">${cornerInner}</svg>`)
  }
  if (showAllCorners) {
    parts.push(`<svg class="export-decor-corner corner-tr" viewBox="0 0 120 120">${cornerInner}</svg>`)
    parts.push(`<svg class="export-decor-corner corner-bl" viewBox="0 0 120 120">${cornerInner}</svg>`)
  }
  if (showAllCorners || showDiagonal) {
    parts.push(`<svg class="export-decor-corner corner-br" viewBox="0 0 120 120">${cornerInner}</svg>`)
  }
  if (showEdges) {
    parts.push(`<svg class="export-decor-edge edge-top" viewBox="0 0 280 42">${edgeInner}</svg>`)
    const bottomEdgeInner = (art.edgeBottom || art.edge).replaceAll('var(--sheet-bg, #fff)', sheetBgHex)
    parts.push(
      `<svg class="export-decor-edge edge-bottom${art.edgeBottom ? ' edge-bottom-upright' : ''}" viewBox="0 0 280 42">${bottomEdgeInner}</svg>`,
    )
  }

  return {
    placement,
    styleId,
    html: `<div class="export-decor-overlay" style="color:${hexColor};opacity:${opacity}" aria-hidden="true">${parts.join('')}</div>`,
  }
}

export function renderSvgToPngDataUrl(svgString, widthPx, heightPx, opacity = 1) {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || !svgString) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    try {
      const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`
      const img = new Image()
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = widthPx
          canvas.height = heightPx
          const ctx = canvas.getContext('2d')
          if (!ctx) {
            resolve(null)
            return
          }
          ctx.clearRect(0, 0, widthPx, heightPx)
          ctx.globalAlpha = Math.min(1, Math.max(0.1, Number(opacity) || 1))
          ctx.drawImage(img, 0, 0, widthPx, heightPx)
          resolve(canvas.toDataURL('image/png'))
        } catch {
          resolve(null)
        }
      }
      img.onerror = () => resolve(null)
      img.src = encoded
    } catch {
      resolve(null)
    }
  })
}
