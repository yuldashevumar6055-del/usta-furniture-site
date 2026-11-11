import type { CategoryId } from "@/lib/content";

const palettes: Record<CategoryId, { wall: string; wood: string; shade: string; stone: string; fabric: string }> = {
  kitchens: { wall: "#b9a794", wood: "#4b3527", shade: "#2b211b", stone: "#b9ad9c", fabric: "#c5b8a8" },
  storage: { wall: "#c6b8a6", wood: "#66513e", shade: "#3d3026", stone: "#bcb09f", fabric: "#c7b9a7" },
  bedrooms: { wall: "#c4b5a4", wood: "#684e3b", shade: "#3d2e23", stone: "#b8aa98", fabric: "#d0c3b4" },
  living: { wall: "#b9ad9f", wood: "#4a382c", shade: "#2c241e", stone: "#b6aa99", fabric: "#c3b5a3" },
  bathrooms: { wall: "#c5c6c1", wood: "#695c4e", shade: "#38332e", stone: "#c3c5bf", fabric: "#d0cec6" },
  workspaces: { wall: "#c8bcac", wood: "#66503b", shade: "#3a2d22", stone: "#bdb09d", fabric: "#c9bba8" },
  hallways: { wall: "#c6b8a7", wood: "#574332", shade: "#33271f", stone: "#b8ad9f", fabric: "#c5b8a7" },
};

export function FurnitureIllustration({ category, wide = false }: { category: CategoryId; wide?: boolean }) {
  const c = palettes[category];
  return (
    <svg
      className="furniture-art"
      viewBox="0 0 1440 820"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
      data-wide={wide}
    >
      <defs>
        <linearGradient id={`room-${category}`} x2="0" y2="1">
          <stop stopColor={c.wall} />
          <stop offset=".72" stopColor="#d2c5b3" />
          <stop offset="1" stopColor="#988674" />
        </linearGradient>
        <linearGradient id={`cabinet-${category}`} x2="1" y2=".2">
          <stop stopColor={c.shade} />
          <stop offset=".5" stopColor={c.wood} />
          <stop offset="1" stopColor={c.shade} />
        </linearGradient>
        <linearGradient id={`floor-${category}`} x2="0" y2="1">
          <stop stopColor="#9b8874" />
          <stop offset="1" stopColor="#665548" />
        </linearGradient>
        <linearGradient id={`stone-${category}`} x2="0" y2="1">
          <stop stopColor="#d6cdbf" />
          <stop offset="1" stopColor={c.stone} />
        </linearGradient>
        <linearGradient id={`shade-${category}`} x2="1">
          <stop stopColor="#17120f" stopOpacity=".62" />
          <stop offset=".52" stopColor="#17120f" stopOpacity=".1" />
          <stop offset="1" stopColor="#17120f" stopOpacity="0" />
        </linearGradient>
        <pattern id={`grain-${category}`} width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M5 0v32M18 0v32M25 0v32" stroke="#e1c8a9" strokeOpacity=".07" />
          <path d="M11 0v32" stroke="#100b08" strokeOpacity=".1" />
        </pattern>
        <pattern id={`marble-${category}`} width="190" height="100" patternUnits="userSpaceOnUse">
          <path d="M-20 70c45-20 61-16 96-45s70-20 132-42M35 119c32-39 49-36 81-68s50-26 94-36" fill="none" stroke="#756a5d" strokeOpacity=".18" strokeWidth="2" />
        </pattern>
        <filter id={`soft-${category}`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="17" />
        </filter>
      </defs>

      <rect width="1440" height="820" fill={`url(#room-${category})`} />
      <path d="M0 0h1440v139H0z" fill="#d2c3b0" opacity=".22" />

      <g opacity=".95">
        <path d="M0 68h268v544H0z" fill="#332920" opacity=".56" />
        <path d="M17 0h8v620h-8zm39 0h5v620h-5z" fill="#211a15" opacity=".8" />
        <path d="M31 0h21v576H31z" fill="#eee2cf" opacity=".15" />
        <path d="M73 80h128v521H73z" fill="#1e1915" opacity=".35" />
        <path d="M86 89v495m17-495v495m18-495v495m17-495v495m18-495v495" stroke="#bca88f" strokeOpacity=".09" strokeWidth="8" />
        <path d="M0 610h490v10H0z" fill="#d3c4b0" opacity=".45" />
      </g>

      <path d="M0 620h1440v200H0z" fill={`url(#floor-${category})`} />
      <path d="M0 635h1440" stroke="#eee2d1" strokeOpacity=".2" strokeWidth="3" />
      <path d="M0 696h1440M0 760h1440" stroke="#3b2e24" strokeOpacity=".13" strokeWidth="2" />
      <path d="M300 620 230 820m260-200 30 200m190-200-60 200m320-200 75 200m170-200 145 200" stroke="#e7d8c5" strokeOpacity=".09" strokeWidth="2" />

      <g>
        <rect x="626" y="112" width="701" height="274" fill={`url(#cabinet-${category})`} />
        <rect x="626" y="112" width="701" height="274" fill={`url(#grain-${category})`} />
        <path d="M761 112v274m137-274v274m141-274v274m143-274v274" stroke="#1b130f" strokeOpacity=".52" strokeWidth="3" />
        <path d="M768 112v274m137-274v274m141-274v274m143-274v274" stroke="#c09a70" strokeOpacity=".12" strokeWidth="2" />
        <rect x="1327" y="112" width="84" height="274" fill="#34251a" />
        <rect x="1335" y="123" width="68" height="250" fill="#c59d69" opacity=".45" />
        <path d="M1338 192h63m-63 81h63" stroke="#f1d8ae" strokeOpacity=".5" strokeWidth="2" />
        <path d="M1338 196h63m-63 81h63" stroke="#e7bd7d" strokeOpacity=".68" strokeWidth="12" filter={`url(#soft-${category})`} />
        <rect x="626" y="386" width="785" height="12" fill="#e1d4c2" />
        <rect x="626" y="399" width="785" height="2" fill="#faf0dc" opacity=".75" />
        <rect x="626" y="400" width="785" height="124" fill={`url(#stone-${category})`} />
        <rect x="626" y="400" width="785" height="124" fill={`url(#marble-${category})`} />
        <rect x="626" y="524" width="785" height="16" fill="#8a7968" />
        <path d="M626 540h700v83H626z" fill={`url(#cabinet-${category})`} />
        <path d="M753 540v83m141-83v83m143-83v83m144-83v83" stroke="#1e1712" strokeOpacity=".55" strokeWidth="3" />
        <path d="M626 540h700v83H626z" fill={`url(#grain-${category})`} />
        <path d="M773 580h37m107 0h38m105 0h38m106 0h37" stroke="#c6a77e" strokeOpacity=".7" strokeWidth="3" />
      </g>

      <g>
        <path d="M743 220V96" stroke="#2b2119" strokeWidth="2" />
        <path d="M744 220h427" stroke="#f3e5c7" strokeOpacity=".85" strokeWidth="5" />
        <path d="M744 220h427" stroke="#f5d6a0" strokeOpacity=".55" strokeWidth="22" filter={`url(#soft-${category})`} />
        <path d="M982 94v-94" stroke="#3b2c20" strokeWidth="2" />
      </g>

      <g opacity=".94">
        <rect x="787" y="457" width="390" height="19" rx="3" fill="#604936" />
        <path d="M813 476h340l-35 22H844z" fill="#493629" />
        <path d="M847 495v125m255-125v125" stroke="#34261d" strokeWidth="13" />
        <path d="M832 620h42m250 0h42" stroke="#2d2119" strokeWidth="10" />
        <ellipse cx="985" cy="636" rx="277" ry="25" fill="#251a13" opacity=".32" />
      </g>

      <g>
        <path d="M729 557c-42 0-68 17-70 55l-5 72h136l-6-72c-3-38-16-55-55-55Z" fill={c.fabric} />
        <path d="M696 581c-15 17-20 57-18 103m72-103c13 19 18 58 16 103" fill="none" stroke="#f0e2d0" strokeOpacity=".48" strokeWidth="5" />
        <path d="M675 683h12v74h-12zm107 0h12v74h-12z" fill="#34261c" />
        <path d="M1050 557c-42 0-68 17-70 55l-5 72h136l-6-72c-3-38-16-55-55-55Z" fill={c.fabric} />
        <path d="M1017 581c-15 17-20 57-18 103m72-103c13 19 18 58 16 103" fill="none" stroke="#f0e2d0" strokeOpacity=".48" strokeWidth="5" />
        <path d="M996 683h12v74h-12zm107 0h12v74h-12z" fill="#34261c" />
      </g>

      <g>
        <path d="M936 468c-3-54 4-99 18-142m0 142c-12-50-21-83-49-108m48 108c12-48 31-73 61-97m-58 97c-1-51-2-92 13-131" fill="none" stroke="#443a28" strokeWidth="4" />
        <path d="M954 371c-34-26-41-55-22-66 26 10 34 31 22 66Zm0 17c24-39 47-49 61-32-6 28-29 40-61 32Zm-13 13c-36-14-55-36-43-54 28 2 44 20 43 54Zm24-49c-2-40 12-61 32-56 12 23 1 43-32 56Z" fill="#57563c" />
        <path d="M910 463h100l-11 13h-78z" fill="#514437" />
        <path d="M921 476h80l-8 29h-64z" fill="#7d6650" />
      </g>

      <path d="M0 0h1440v820H0z" fill={`url(#shade-${category})`} />
    </svg>
  );
}
