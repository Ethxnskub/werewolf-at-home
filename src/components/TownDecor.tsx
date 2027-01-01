/** Decorative medieval town backdrop: night sky, rooftops, church spire, town wall and lanterns. */
export default function TownDecor() {
  const corner = (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 4h30" />
      <path d="M4 4v30" />
      <path d="M11 11h15c-1.8 6.4-7.6 12.2-14 14" />
      <path d="M11 11v15c6.4-1.8 12.2-7.6 14-14" />
      <path d="M34 4c4.5 0 8 3.5 8 8" />
      <path d="M4 34c0 4.5 3.5 8 8 8" />
      <circle cx="11" cy="11" r="2.4" fill="currentColor" stroke="none" />
    </svg>
  );

  const wall = (
    <>
      <span className="town-brick town-brick-top" />
      <span className="town-brick town-brick-bottom" />
      <span className="town-brick town-brick-left" />
      <span className="town-brick town-brick-right" />
      <span className="town-corner town-corner-tl">{corner}</span>
      <span className="town-corner town-corner-tr">{corner}</span>
      <span className="town-corner town-corner-bl">{corner}</span>
      <span className="town-corner town-corner-br">{corner}</span>
      <span className="town-stud town-stud-tl" />
      <span className="town-stud town-stud-tr" />
      <span className="town-stud town-stud-bl" />
      <span className="town-stud town-stud-br" />
    </>
  );

  return (
    <div className="town-decor" aria-hidden="true">
      <div className="town-sky" />

      <svg className="town-crest" viewBox="0 0 320 320" fill="none">
        <g stroke="currentColor" strokeWidth="1.6">
          <circle cx="160" cy="160" r="150" />
          <circle cx="160" cy="160" r="138" strokeDasharray="2 8" strokeLinecap="round" />
          <circle cx="160" cy="160" r="120" opacity="0.7" />
        </g>
        <g stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M160 62 L236 84 V156 C236 208 202 244 160 262 C118 244 84 208 84 156 V84 Z" />
          <path d="M136 214 V176 h48 V214" />
          <path d="M148 214 V192 a12 12 0 0 1 24 0 V214" />
          <path d="M136 176 v-10 h8 v6 h8 v-6 h16 v6 h8 v-6 h8 v10" />
        </g>
        <path
          d="M174 104 A34 34 0 1 0 174 168 A26 26 0 1 1 174 104 Z"
          fill="currentColor"
        />
      </svg>

      <svg className="town-skyline" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice">
        <defs>
          <radialGradient id="town-horizon" cx="50%" cy="100%" r="70%">
            <stop offset="0" stopColor="#d7a84b" stopOpacity="0.18" />
            <stop offset="0.55" stopColor="#d7a84b" stopOpacity="0.06" />
            <stop offset="1" stopColor="#d7a84b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="town-ground-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#070a0e" stopOpacity="0" />
            <stop offset="0.6" stopColor="#070a0e" stopOpacity="0.72" />
            <stop offset="1" stopColor="#06090d" stopOpacity="0.96" />
          </linearGradient>
          <pattern id="town-cobble" width="52" height="22" patternUnits="userSpaceOnUse">
            <rect width="52" height="22" fill="#080c11" />
            <ellipse cx="14" cy="6" rx="12" ry="5" fill="#141b23" />
            <ellipse cx="40" cy="14" rx="11" ry="4.5" fill="#111820" />
            <ellipse cx="12" cy="18" rx="8" ry="3" fill="#0e151c" />
            <ellipse cx="38" cy="3" rx="7" ry="2.4" fill="#16202a" />
          </pattern>
        </defs>

        <ellipse cx="720" cy="390" rx="620" ry="150" fill="url(#town-horizon)" />

        {/* Far hills and distant roofline */}
        <g fill="#0d141b">
          <path d="M0 330 Q 150 296 310 316 T 620 312 T 930 318 T 1240 304 T 1440 320 L 1440 420 L 0 420 Z" />
          <path d="M0 312l26-22 30 22v-6l24-20 26 20v-4l20-18 24 18v36H0Z" />
          <path d="M960 306l28-24 32 24v-8l26-22 28 22v-6l24-20 26 20v44H960Z" />
          <path d="M1232 318l22-18 24 18v-4l20-16 22 16v-4l18-14 22 14v38h-128Z" />
        </g>

        {/* Mid row: left houses */}
        <g fill="#151d26" stroke="#0a1016" strokeWidth="1.5">
          <rect x="132" y="272" width="12" height="26" />
          <path d="M48 318 L106 260 L164 318 Z" />
          <rect x="56" y="318" width="100" height="102" />
          <rect x="242" y="236" width="11" height="26" />
          <path d="M166 290 L222 224 L278 290 Z" />
          <rect x="176" y="290" width="92" height="130" />
          <path d="M282 332 L336 282 L390 332 Z" />
          <rect x="292" y="332" width="88" height="88" />
          <path d="M102 318 v102 M246 290 v130 M336 332 v88" stroke="#0c1218" strokeWidth="1.2" />
          <path d="M176 340 h92 M222 290 v130 M292 366 h88" stroke="#0c1218" strokeWidth="1.2" />
        </g>
        {/* Lit windows, left houses */}
        <g fill="#e5b75f" opacity="0.62">
          <rect x="78" y="342" width="9" height="13" rx="1" />
          <rect x="116" y="342" width="9" height="13" rx="1" />
          <rect x="190" y="306" width="9" height="12" rx="1" />
          <rect x="238" y="306" width="9" height="12" rx="1" />
          <rect x="190" y="356" width="9" height="12" rx="1" />
          <rect x="238" y="356" width="9" height="12" rx="1" />
          <rect x="312" y="350" width="9" height="12" rx="1" />
          <rect x="352" y="350" width="9" height="12" rx="1" />
        </g>

        {/* Church with bell tower and spire */}
        <g fill="#131b24" stroke="#0a1016" strokeWidth="1.5">
          <path d="M382 318 L439 264 L496 318 Z" />
          <rect x="392" y="318" width="96" height="102" />
          <rect x="414" y="180" width="50" height="240" />
          <path d="M407 182 L439 74 L471 182 Z" />
          <path d="M439 74 V52" stroke="#131b24" strokeWidth="2" />
          <circle cx="439" cy="48" r="3" fill="#131b24" stroke="none" />
        </g>
        <g fill="#0a0f14">
          <path d="M432 246 v-16 a7 7 0 0 1 14 0 v16 Z" />
          <path d="M430 372 v-34 a9 9 0 0 1 18 0 v34 Z" />
        </g>
        <g fill="#e5b75f" opacity="0.6">
          <rect x="432" y="252" width="14" height="16" rx="6" />
          <rect x="404" y="348" width="8" height="14" rx="1" />
          <rect x="468" y="348" width="8" height="14" rx="1" />
        </g>
        <circle cx="439" cy="288" r="10" fill="none" stroke="#d7a84b" strokeWidth="1.6" opacity="0.5" />
        <circle cx="439" cy="288" r="3" fill="#d7a84b" opacity="0.5" />

        {/* Pines between the church and the wall */}
        <g fill="#101820">
          <path d="M518 420 L540 336 L562 420 Z" />
          <path d="M528 420 L540 366 L552 420 Z" />
          <path d="M560 420 L578 356 L596 420 Z" />
        </g>

        {/* Town wall with crenellations on both sides of the gatehouse */}
        <g fill="#121a23">
          <rect x="540" y="330" width="150" height="90" />
          {[0, 22, 44, 66, 88, 110, 132].map((dx) => (
            <rect key={`l-${dx}`} x={540 + dx} y="322" width="12" height="9" />
          ))}
          <rect x="790" y="330" width="140" height="90" />
          {[0, 21, 42, 63, 84, 105, 126].map((dx) => (
            <rect key={`r-${dx}`} x={790 + dx} y="322" width="12" height="9" />
          ))}
        </g>
        <g stroke="#0a1016" strokeWidth="1.2" opacity="0.8">
          <path d="M556 330v90 M582 330v90 M608 330v90 M634 330v90 M660 330v90" />
          <path d="M806 330v90 M832 330v90 M858 330v90 M884 330v90 M910 330v90" />
          <path d="M540 358h150 M790 358h140" />
        </g>

        {/* Gatehouse */}
        <g fill="#17202a" stroke="#0a1016" strokeWidth="1.5">
          <rect x="664" y="268" width="132" height="152" />
          {[0, 30, 60, 90, 114].map((dx) => (
            <rect key={`g-${dx}`} x={664 + dx} y="258" width="18" height="11" />
          ))}
        </g>
        <path d="M706 420 V356 A24 24 0 0 1 754 356 V420 Z" fill="#090e13" stroke="#0a1016" strokeWidth="1.5" />
        <path d="M714 420 V358 A16 16 0 0 1 746 358 V420 Z" fill="#d7a84b" opacity="0.2" />
        <g stroke="#070b0f" strokeWidth="2">
          <path d="M722 358 V420 M730 352 V420 M738 358 V420" />
          <path d="M706 380 H754" />
        </g>
        <g fill="#e5b75f" opacity="0.6">
          <rect x="684" y="300" width="6" height="15" rx="1" />
          <rect x="770" y="300" width="6" height="15" rx="1" />
        </g>
        <g fill="#d7a84b">
          <circle cx="688" cy="352" r="2.6" />
          <circle cx="774" cy="352" r="2.6" />
        </g>
        <g fill="#d7a84b" opacity="0.14">
          <circle cx="688" cy="352" r="12" />
          <circle cx="774" cy="352" r="12" />
        </g>

        {/* Right houses and watchtower */}
        <g fill="#151d26" stroke="#0a1016" strokeWidth="1.5">
          <rect x="1000" y="268" width="11" height="26" />
          <path d="M922 312 L974 260 L1026 312 Z" />
          <rect x="930" y="312" width="90" height="108" />
          <path d="M1030 288 L1086 224 L1142 288 Z" />
          <rect x="1040" y="288" width="92" height="132" />
          <path d="M1140 324 L1195 274 L1250 324 Z" />
          <rect x="1150" y="324" width="90" height="96" />
          <rect x="1260" y="206" width="58" height="214" />
          <path d="M1250 208 L1289 132 L1328 208 Z" />
          <path d="M1328 308 L1384 254 L1440 308 V420 H1328 Z" />
          <path d="M1086 288 v132 M974 312 v108 M1195 324 v96" stroke="#0c1218" strokeWidth="1.2" />
          <path d="M1040 344 h92 M1040 384 h92 M930 366 h90" stroke="#0c1218" strokeWidth="1.2" />
        </g>
        <g fill="#e5b75f" opacity="0.62">
          <rect x="952" y="334" width="9" height="12" rx="1" />
          <rect x="990" y="334" width="9" height="12" rx="1" />
          <rect x="952" y="374" width="9" height="12" rx="1" />
          <rect x="1056" y="304" width="9" height="12" rx="1" />
          <rect x="1098" y="304" width="9" height="12" rx="1" />
          <rect x="1056" y="360" width="9" height="12" rx="1" />
          <rect x="1098" y="360" width="9" height="12" rx="1" />
          <rect x="1056" y="398" width="9" height="12" rx="1" />
          <rect x="1172" y="346" width="9" height="12" rx="1" />
          <rect x="1212" y="346" width="9" height="12" rx="1" />
          <rect x="1172" y="384" width="9" height="12" rx="1" />
          <rect x="1352" y="330" width="9" height="12" rx="1" />
          <rect x="1394" y="330" width="9" height="12" rx="1" />
          <rect x="1352" y="370" width="9" height="12" rx="1" />
        </g>
        <g fill="#0a0f14">
          <rect x="1284" y="238" width="6" height="16" rx="2" />
          <rect x="1284" y="282" width="6" height="16" rx="2" />
        </g>
        <circle cx="1289" cy="330" r="9" fill="none" stroke="#d7a84b" strokeWidth="1.4" opacity="0.45" />

        {/* Pines at the right edge */}
        <g fill="#101820">
          <path d="M1372 420 L1394 342 L1416 420 Z" />
          <path d="M1410 420 L1426 362 L1442 420 Z" />
        </g>

        {/* Foreground: cobbled street fading into the town */}
        <rect x="0" y="360" width="1440" height="60" fill="url(#town-ground-fade)" />
        <rect x="0" y="398" width="1440" height="22" fill="url(#town-cobble)" opacity="0.9" />
        <rect x="0" y="392" width="1440" height="8" fill="url(#town-ground-fade)" />
      </svg>

      <div className="town-wall">{wall}</div>

      <div className="town-piece town-piece-banner">
        <svg viewBox="0 0 96 200" fill="none">
          <rect x="8" y="8" width="80" height="7" rx="3.5" fill="#6a4d2f" stroke="#2a1d12" strokeWidth="1.5" />
          <circle cx="8" cy="11.5" r="5" fill="#d7a84b" stroke="#6c4a15" strokeWidth="1.5" />
          <circle cx="88" cy="11.5" r="5" fill="#d7a84b" stroke="#6c4a15" strokeWidth="1.5" />
          <path d="M22 15 H74 V148 L60 160 L48 146 L36 160 L22 148 Z" fill="#7a2f27" stroke="#4f1d18" strokeWidth="1.5" />
          <path d="M27 20 H69 V141 L60 150 L48 139 L36 150 L27 141 Z" stroke="#d7a84b" strokeWidth="1" opacity="0.55" />
          <path d="M54 54 A15 15 0 1 0 54 82 A11 11 0 1 1 54 54 Z" fill="#e8c579" opacity="0.9" />
          <path d="M36 96 h24 M42 106 h12" stroke="#e8c579" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
          <path d="M22 148 v12 M36 160 v10 M60 160 v10 M74 148 v12" stroke="#d7a84b" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </svg>
      </div>

      <div className="town-piece town-piece-sign">
        <svg viewBox="0 0 120 200" fill="none">
          <path d="M112 0 V92" stroke="#1b222a" strokeWidth="7" strokeLinecap="round" />
          <path d="M110 20 H52" stroke="#1b222a" strokeWidth="6" strokeLinecap="round" />
          <path d="M52 20 C 40 20 38 32 48 34" stroke="#1b222a" strokeWidth="4" strokeLinecap="round" />
          <path d="M100 34 Q 96 74 110 92" stroke="#1b222a" strokeWidth="4" strokeLinecap="round" />
          <path d="M56 26 V46 M92 26 V46" stroke="#3a4652" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="14" y="44" width="82" height="58" rx="6" fill="#3b2a19" stroke="#8c6221" strokeWidth="2.5" />
          <rect x="20" y="50" width="70" height="46" rx="3" stroke="#d7a84b" strokeWidth="1" opacity="0.55" />
          <path d="M72 60 A12 12 0 1 0 72 84 A9 9 0 1 1 72 60 Z" fill="#e8c579" opacity="0.9" />
          <path d="M36 68 h14 M36 78 h14" stroke="#e8c579" strokeWidth="2.2" strokeLinecap="round" opacity="0.75" />
          <path d="M40 102 l4 6 4-6 M66 102 l4 6 4-6" stroke="#8c6221" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>

      <div className="town-piece town-piece-lantern">
        <svg viewBox="0 0 130 274" fill="none">
          <defs>
            <radialGradient id="town-lantern-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#f0c36a" stopOpacity="0.34" />
              <stop offset="0.55" stopColor="#d7a84b" stopOpacity="0.12" />
              <stop offset="1" stopColor="#d7a84b" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="town-lantern-glass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffe6a8" />
              <stop offset="0.55" stopColor="#f0c36a" />
              <stop offset="1" stopColor="#c98f33" />
            </linearGradient>
          </defs>
          <circle cx="86" cy="118" r="62" fill="url(#town-lantern-glow)" />
          <rect x="57" y="60" width="8" height="200" fill="#1b222a" />
          <rect x="41" y="256" width="40" height="12" rx="3" fill="#232d38" stroke="#0e141a" strokeWidth="1.5" />
          <rect x="50" y="248" width="22" height="9" fill="#2b3440" stroke="#0e141a" strokeWidth="1.5" />
          <path d="M61 74 Q 88 50 104 62" stroke="#1b222a" strokeWidth="6" strokeLinecap="round" />
          <path d="M104 62 q 10 4 4 14" stroke="#1b222a" strokeWidth="4" strokeLinecap="round" />
          <path d="M88 64 V94" stroke="#3a4652" strokeWidth="2.5" />
          <path d="M76 98 Q 88 80 100 98 Z" fill="#1b222a" />
          <rect x="78" y="98" width="20" height="40" rx="2" fill="url(#town-lantern-glass)" stroke="#1b222a" strokeWidth="3" />
          <path d="M88 98 V138 M78 118 H98" stroke="#3a2a12" strokeWidth="2" opacity="0.65" />
          <rect x="74" y="136" width="28" height="6" rx="2" fill="#1b222a" />
          <circle cx="88" cy="148" r="3" fill="#d7a84b" />
        </svg>
      </div>
    </div>
  );
}
