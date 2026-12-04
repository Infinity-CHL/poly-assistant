import { writeFileSync } from 'node:fs'
import { artCoat, artDirections, artEye, artMouth, artMouths } from '../../../src/shared/ui/persona-v2/art.ts'

const palette = artDirections.heritage
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="154" height="126" viewBox="0 0 154 126">
<defs><radialGradient id="coat" cx=".29" cy=".15" r=".92">
<stop stop-color="${palette.light}"/><stop offset=".47" stop-color="${palette.mid}"/><stop offset=".80" stop-color="${palette.shade}"/><stop offset="1" stop-color="${palette.edge}"/>
</radialGradient></defs>
<path id="body" d="${artCoat('heritage')}" fill="url(#coat)"/>
<path id="left-eye" d="${artEye(1,0)}" transform="translate(56 69) rotate(-12)" fill="#fffcff"/>
<path id="right-eye" d="${artEye(1,0)}" transform="translate(88 65) rotate(-12)" fill="#fffcff"/>
<path id="mouth" d="${artMouth(artMouths.smile)}" fill="#fffcff"/>
<path id="star" d="M0 -10Q2 -2 10 0Q2 2 0 10Q-2 2 -10 0Q-2 -2 0 -10Z" transform="translate(133 22) scale(.66)" fill="${palette.shade}"/>
</svg>\n`
writeFileSync(new URL('./subject.svg', import.meta.url), svg)
