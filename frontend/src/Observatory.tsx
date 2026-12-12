import { memo } from "react";
import "./observatory.css";

// Fixed stars and tree silhouettes give every visit the same patch of sky.
import { noise } from "./sky";

function grove(start: number, end: number, count: number, base: number, height: number) {
  return Array.from({ length: count }, (_, i) => {
    const seed = start + i * 13;
    const x = start + ((end - start) * (i + noise(seed))) / count;
    const y = base + noise(seed + 8) * 16;
    const h = height * (0.34 + 0.76 * noise(seed + 1));
    return <use key={i} href="#obs-pine" transform={"translate(" + x + " " + y + ") scale(" + h / 100 + ")"} />;
  });
}

const sky = Array.from({ length: 156 }, (_, i) => {
  const x = 130 + 1030 * noise(i + 351);
  const y = noise(i + 570) * 201;
  const size = 0.4 + noise(i) ** 3 * 1.2;
  return <circle key={i} cx={x} cy={y} r={size} opacity={0.22 + 0.72 * noise(i + 999)} />;
});

function Observatory() {
  return (
    <div className="observatory" aria-hidden="true">
      <svg className="observatory-scene" viewBox="0 0 1160 360" focusable="false">
        <defs>
          <linearGradient id="obs-sky" x2="0" y2="1">
            <stop stopColor="#0d1b40" />
            <stop offset=".29" stopColor="#1f4277" />
            <stop offset=".59" stopColor="#4e8cac" />
            <stop offset=".81" stopColor="#efbd90" />
            <stop offset="1" stopColor="#65859c" />
          </linearGradient>
          <radialGradient id="obs-moonlight">
            <stop stopColor="#caedf0" stopOpacity=".46" />
            <stop offset=".39" stopColor="#96d9e4" stopOpacity=".2" />
            <stop offset="1" stopColor="#82cbe9" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="obs-dome" x1=".04" y1=".42" x2=".98" y2=".62">
            <stop stopColor="#b8ebeb" />
            <stop offset=".12" stopColor="#78b5c8" />
            <stop offset=".36" stopColor="#437899" />
            <stop offset=".74" stopColor="#253f65" />
            <stop offset="1" stopColor="#12213f" />
          </linearGradient>
          <linearGradient id="obs-bay">
            <stop stopColor="#162c52" />
            <stop offset=".59" stopColor="#8cbdc3" />
            <stop offset="1" stopColor="#42678f" />
          </linearGradient>
          <linearGradient id="obs-route" x1="0" y1="1" x2="1" y2="0">
            <stop stopColor="#91ecff" />
            <stop offset="1" stopColor="#8deaff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="obs-glass" x2="0" y2="1">
            <stop stopColor="#fffbc2" />
            <stop offset=".55" stopColor="#ffd185" />
            <stop offset="1" stopColor="#fa9061" />
          </linearGradient>
          <radialGradient id="obs-amber">
            <stop stopColor="#ffcf72" stopOpacity=".74" />
            <stop offset=".55" stopColor="#ff9950" stopOpacity=".23" />
            <stop offset="1" stopColor="#fab060" stopOpacity="0" />
          </radialGradient>
          <g id="obs-star">
            <path d="M0-7C.9-1.7 1.6-.7 5.6 0 1.4.9.6 1.4 0 7-.8 1.5-1.4.7-5.5 0-1.3-.9-.8-1.5 0-7Z" />
            <circle r="1.25" fill="#fffad7" />
          </g>
          <path id="obs-pine" d="M-2 0v-17l-15 6 4-6-11 3 13-13-7 2 8-10-11 4 12-16-6 2 8-10-8 4 8-15-4 1 7-13-4 2 6-13-2 2 4-13 4 16-2-1 5 9-3-1 7 15-5-2 8 12-6-1 10 13-8-2 8 11-6-2 10 11-7-1 7 9-11-3 6 9-15-7V0Z" />
          <g id="obs-window">
            <path d="M-8 1h16v-21q0-9-8-9t-8 9Z" fill="#13243f" />
            <path d="M-5 0H5v-20q0-6-5-6t-5 6Z" fill="url(#obs-glass)" />
            <path d="M0-26V1M-6-18H6M-6-9H6" stroke="#884d3a" strokeWidth="1.35" />
            <path d="M-8 1H8" stroke="#cd8561" strokeWidth="2" />
          </g>
          <g id="obs-lamp">
            <circle r="15" fill="url(#obs-amber)" />
            <path d="M-2-3H2L1 3h-2Z" fill="#fff6ad" />
            <path d="M-3-3H3L0-6Z" fill="#25334c" />
          </g>
        </defs>
        <path fill="url(#obs-sky)" d="M0 0H1160V360H0Z" />
        <ellipse fill="url(#obs-moonlight)" cx="607" cy="130" rx="348" ry="230" />
        <g fill="#dcf6fb">{sky}</g>
        <g fill="none" stroke="#a2e6ee" opacity=".42" strokeWidth=".72">
          <path d="M392 179Q614-12 879-23" />
          <path d="M339 197Q562 3 845-24" strokeDasharray="1 5" />
          <path d="M862 145Q1020 6 1189 15" strokeDasharray="58 9 2 10 65 13" />
        </g>
        <g className="obs-signal" fill="#d8f6ff">
          <use href="#obs-star" x="589" y="59" />
          <use href="#obs-star" x="720" y="74" />
          <use href="#obs-star" x="1068" y="82" />
          <use href="#obs-star" transform="translate(962 24) scale(.76)" />
          <use href="#obs-star" transform="translate(492 116) scale(.8)" />
        </g>
        <g className="obs-meteor">
          <path fill="url(#obs-route)" d="M927 103 1085 18 929 105Z" />
          <circle cx="928" cy="104" r="1.8" fill="#f6fdff" />
        </g>
        {/* A pale crescent and its unlit, barely visible side. */}
        <circle cx="627" cy="97" r="43" fill="#7eb6c2" opacity=".16" />
        <path d="M625 54A43 43 0 1 0 669 107C634 121 603 82 625 54Z" fill="#fff2c9" />
        <path d="M594 74q-13 22 1 44t39 17q-27 1-37-20-9-19-3-41" fill="#fffcef" />
        <g opacity=".66" fill="#93cdd8">
          <path d="M425 168q19-2 30-10t23-6q19-16 38-6 5 3 10 3 13-1 23 6 6 5 23 5l21 2-47 4-58-3Z" />
          <path d="M500 175 629 171 538 178Zm116-47 21-3q8-6 18-3 19-12 33-1l11 1 24 4-27 1Z" />
          <path d="M955 139l33-7q13-12 33-5l15-1 31 8-46-1Zm113-26 25-6q14-14 31-6 11-6 36 2v7Z" />
        </g>
        <path fill="#ebdec4" opacity=".72" d="m570 205 54-6q15-12 34-5l13-2 51 7-83 2Zm26 11 129-8-26 5Z" />
        {/* Ridge silhouettes and a narrow reflection in the mountain lake. */}
        <path fill="#54799a" d="M254 218 377 161 405 183 440 179 527 214 557 195 582 208 598 205 624 218 679 167 687 169 708 149 768 187 832 209 889 181 917 187 975 147 1001 159 1011 156 1067 191 1160 202V308H254Z" />
        <path fill="#85afc1" d="m638 205 41-38 8 2 21-20 21 14-21-7-7 19-5-7-21 21 4-11Zm302-34 35-24 26 12-26-6-5 11-3-5Z" />
        <path fill="#345d81" d="M270 204 403 168 468 210 501 201 556 230 570 228 639 258 694 210 717 220 807 193 937 207 1045 148 1066 144 1105 112 1160 144V306H270Z" />
        <path d="m991 180 54-32 21-4 39-32 31 18-32-11-7 12-3-5-27 28-12-2-27 22 5-11Z" fill="#81afc0" />
        <path d="M0 251H1051V345H0Z" fill="url(#obs-bay)" />
        <path d="M273 200 455 218 480 229 530 240 626 252 519 255Z" fill="#2b4f72" />
        <path fill="#d1dfcf" opacity=".78" d="m581 256 85-1-29 3Zm18 8 44-2-11 3Zm-24 6 92-2-25 3Zm36 10 48-3 40 3Zm-66 4 73-2-20 3Z" />
        <path fill="#244361" d="M944 242 1060 190 1085 190 1160 149V318L935 298Z" />
        <g fill="#193756">
          {grove(963, 1157, 33, 250, 62)}
          <path d="M927 262 1018 228 1084 237 1160 208V310H927Z" />
        </g>
        {/* Observatory terraces, warm-lit stair and fractured escarpment. */}
        <path fill="#172a47" d="m524 360 36-47 64-19 33-26 43-6 24-17 70-17 88 4 28 19 44 4 65 58 64 47Z" />
        <path fill="#345372" d="m566 318 59-24 34-25 53-6-24 8-41 34-20 7-25 38 4-32Zm126-54 51-19 48 3-71 17-23 27 14-25-54 34Zm67 42 56-41 12 4-17 38-9-1-27 38 13-31-23 12Z" />
        <path fill="#0b203c" d="M774 360 839 277 861 267 872 252 892 253 935 277 980 284 1046 360Z" />
        <path d="m663 360 64-40 71-18-79-6 24-22 38-10 7-13 36-3-27 11-7 12-43 9-11 10 86 8-19 11-63 18-39 33Z" fill="#92695e" />
        <path d="m686 360 46-37 74-18 5-4-78-6-5-4 16-14 41-9 8-12 17-5" fill="none" stroke="#d99b67" strokeWidth="2.6" strokeDasharray="7 2 4 1" />
        <g fill="#11243e">{grove(850, 971, 14, 274, 84)}{grove(629, 725, 16, 279, 47)}</g>
        <g stroke="#283b51" strokeWidth="1.8">
          <path d="M646 269v-30l-5-3h11m85 65v-26l-5-4h11m25 68v-27l-6-3h13" fill="none" />
          <use href="#obs-lamp" x="646" y="244" stroke="none" />
          <use href="#obs-lamp" x="737" y="280" stroke="none" />
          <use href="#obs-lamp" x="768" y="316" stroke="none" />
        </g>
        <g strokeLinejoin="round">
          {/* Stone drum, gallery and cupola. */}
          <path fill="#0b192f" d="M748 165H880V246L852 255H773L748 250Z" />
          <path fill="#6686a1" d="M753 178H813V252H773L753 247Z" />
          <path fill="#355273" d="M777 178H843L838 252H778Z" />
          <path fill="#243c5d" d="M824 178H870V247L843 252H824Z" />
          <path fill="#9dc4c6" d="M753 177h5v69l-5-1Z" />
          <path fill="#142848" d="M749 224 776 226H844L877 220V225L844 232H776L749 229Z" />
          <g className="obs-windows">
            {[769, 791, 814, 837, 858].map((x, i) => <use key={x} href="#obs-window" x={x} y={i === 0 || i === 4 ? 218 : 221} />)}
          </g>
          <path d="M783 253v-12q0-9 9-9t9 9v12Z" fill="#112540" />
          <path d="M786 253v-12q0-6 6-6t6 6v12Z" fill="url(#obs-glass)" />
          <path fill="#11243d" d="M739 163 774 169H850L883 161V176L846 184H773L739 178Z" />
          <path fill="#b47e5b" d="M740 170 773 175H850L882 168V172L850 179H773L740 174Z" />
          <path d="M742 166A68 68 0 0 1 878 165L849 171H774Z" fill="url(#obs-dome)" stroke="#0c223c" strokeWidth="2.7" />
          <path fill="none" stroke="#a6d6d8" strokeWidth="2.6" d="M744 159Q752 107 803 99" />
          <path fill="none" stroke="#183c5d" strokeWidth="2" d="M806 99Q768 108 763 169M808 99Q788 111 787 170M813 98Q833 123 826 172M816 99Q850 114 854 169" />
          <path fill="none" stroke="#b3e4dc" strokeWidth="1.1" d="M803 99Q766 108 761 167M805 100Q787 114 785 169" />
          <path d="M751 135Q798 149 863 136" fill="none" stroke="#213f5d" strokeWidth="2.5" />
          <path d="M751 134Q798 148 863 135" fill="none" stroke="#a4c9c5" />
          <path d="M816 98q35 7 42 67l17-4q-11-57-59-63Z" fill="#08172f" />
          <path d="M816 98q35 7 42 67m-41-66q47 9 58 61" fill="none" stroke="#daac75" strokeWidth="3.5" />
          <g className="obs-scope-joint">
            <g transform="translate(843 132) rotate(-31)">
              <path d="M-12-10 43-14V14L-12 10Z" fill="#1a2e4a" stroke="#0d1c32" strokeWidth="3" />
              <path d="M-11-10 45-14V-3H-11Z" fill="#6194aa" />
              <path d="M-8-10 44-13V-9L-8-6Z" fill="#b3d9d9" />
              <path d="M22-15h8v30h-8Z" fill="#e0a266" stroke="#141d30" strokeWidth="2" />
              <path d="M36-17 91-20V20L36 17Z" fill="#1e3558" stroke="#0b1d38" strokeWidth="3" />
              <path d="M37-16 91-19V-5L37-3Z" fill="#6c9db8" />
              <path d="M37-16 91-19V-14L37-12Z" fill="#b1e7e2" />
              <path d="M37 9 90 12V17L37 14Z" fill="#365076" />
              <path d="M36-19H43V19H36ZM78-22H91V22H78Z" fill="#dd9c5c" stroke="#17233a" strokeWidth="2.5" />
              <path d="M36-15H43M79-17H89" stroke="#ffe7a2" strokeWidth="4" />
              <ellipse cx="91" rx="8" ry="21" fill="#0f2037" stroke="#f7c07a" strokeWidth="3" />
              <ellipse cx="92" rx="4" ry="16" fill="#47758f" />
              <path d="M92-14Q96-10 95-3" fill="none" stroke="#bdfdf5" strokeWidth="2" />
            </g>
          </g>
          {/* The keeper's house. */}
          <path d="M686 223 724 188 777 226V258L685 258Z" fill="#132845" />
          <path d="M687 217 711 194 733 218V257H687Z" fill="#8e7471" />
          <path d="M733 220H772V258H733Z" fill="#2e405a" />
          <path d="M746 207V180H756V207Z" fill="#385471" />
          <path d="M744 183H758" stroke="#112844" strokeWidth="5" />
          <path d="M680 222 710 186H748L778 224H732L710 198 686 225Z" fill="#10203b" />
          <path d="M679 221 710 186H748L761 201M709 187 736 220" fill="none" stroke="#a9cdda" strokeWidth="3.3" />
          <path d="M694 254V233H704V254ZM713 254V233H723V254Z" fill="url(#obs-glass)" />
          <path d="M689 242H726M699 233V255M718 233V255" fill="none" stroke="#703f36" />
          <path d="M740 230H766V247H740Z" fill="url(#obs-glass)" />
          <path d="M748 229V250M758 229V250M739 238H770" stroke="#573731" strokeWidth="2" />
          <circle cx="710" cy="215" r="7" fill="#172e4b" />
          <circle cx="710" cy="215" r="4" fill="#ffda86" />
          <path d="M675 258H779M811 254H861L901 244" fill="none" stroke="#13203b" strokeWidth="6" />
          <g stroke="#24324e" strokeWidth="2.2" fill="none">
            <path d="M812 251V239L863 237 898 227V245M830 237V251M848 236V252M865 234V250M882 230V247" />
          </g>
          <g className="obs-windows">
            <ellipse fill="url(#obs-amber)" cx="790" cy="247" rx="31" ry="26" />
            <ellipse fill="url(#obs-amber)" cx="715" cy="243" rx="54" ry="29" opacity=".63" />
          </g>
        </g>
        <g fill="#0c1c36">
          {grove(475, 629, 21, 352, 68)}
          {grove(868, 1169, 36, 335, 81)}
          <use href="#obs-pine" transform="translate(1027 320) scale(1.37)" />
          <use href="#obs-pine" transform="translate(1101 318) scale(1.66)" />
          <path d="m853 360 56-46 11 2 45-20 98-4 97-71V360ZM0 360V222L419 272 548 335 660 354Z" />
        </g>
        <g fill="#071329">
          <use href="#obs-pine" transform="translate(1182 368) scale(2.65)" />
          <use href="#obs-pine" transform="translate(1066 381) scale(1.38)" />
          <use href="#obs-pine" transform="translate(527 383) scale(1.37)" />
          <path d="M0 238 354 293 559 341 621 336 655 360H0ZM941 360 1003 335 1040 346 1160 295V360Z" />
        </g>
      </svg>
    </div>
  );
}

export default memo(Observatory);
