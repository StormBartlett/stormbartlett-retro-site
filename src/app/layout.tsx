import { Albert_Sans, Martian_Mono, Jersey_20, Silkscreen, VT323 } from "next/font/google";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./eras/shell.css";
import "./eras/hud.css";
import "./eras/classic.css";
import "./eras/laptop.css";
import "./eras/workstation.css";
import "./eras/spatial.css";
import "./eras/morph.css";
import EraSprite from "./eras/EraSprite";
import { THEME_BOOT_SCRIPT } from "./eras/themeBoot";
import { ERA_BOOT_SCRIPT, MODEL_BOOT_TEST, PRELOAD_BOOT_SCRIPT } from "./bootView";

export const metadata: Metadata = {
  title: "Storm Bartlett",
  description: "Storm Bartlett, software engineer focused on AI and agentic systems.",
  icons: {
    icon: "/lightning-logo-black.svg",
    shortcut: "/lightning-logo-black.svg",
    apple: "/lightning-logo-black.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Self-hosted. None is preloaded: a visitor only downloads the faces of the eras they open.
const silkscreen = Silkscreen({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-silkscreen", display: "swap", preload: false });
const vt323 = VT323({ weight: "400", subsets: ["latin"], variable: "--font-vt323", display: "swap", preload: false });
const chicago = Jersey_20({ weight: "400", subsets: ["latin"], variable: "--font-chicago", display: "swap", preload: false });
const martianMono = Martian_Mono({ subsets: ["latin"], axes: ["wdth"], variable: "--font-martian", display: "swap", preload: false });
const albertSans = Albert_Sans({ subsets: ["latin"], variable: "--font-albert", display: "swap", preload: false });

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${silkscreen.variable} ${vt323.variable} ${chicago.variable} ${martianMono.variable} ${albertSans.variable}`}>
      <head>
        {/* Visitors who open in the 3D view (desktop by default, phones that chose it): skip painting the flat desktop first, and start
            their computer, the desk and the renderer downloading alongside the page instead of after the 3D code arrives. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(${MODEL_BOOT_TEST})document.documentElement.dataset.boot="model"}catch(e){}${ERA_BOOT_SCRIPT}${THEME_BOOT_SCRIPT}${PRELOAD_BOOT_SCRIPT}` }} />
        <link rel="icon" href="/favicon.ico?v=2" sizes="any" />
        <link rel="icon" href="/favicon-32x32.png?v=2" type="image/png" sizes="32x32" />
        <link rel="icon" href="/lightning-logo-black.svg?v=2" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2" sizes="180x180" />
        <link rel="mask-icon" href="/lightning-logo-black.svg?v=2" color="#000000" />
      </head>
      <body>
        <div className="crt">
          <div className="content">
            {/* Inline 1-bit icon sprite */}
            <svg width="0" height="0" style={{position:"absolute", left:-9999, visibility:"hidden"}} aria-hidden="true" focusable="false">
              <defs>
                <symbol id="icon-file" viewBox="0 0 32 32">
                  <path fill="#ffffff" stroke="#000" strokeWidth="1" d="M6 1.5h14l6 6v23H6z"/>
                  <path fill="#fff" stroke="#000" strokeWidth="1" d="M20 1.5v7h7"/>
                  <path d="M6 1.5h14v7h7v22H6z" fill="none" stroke="#000" strokeWidth="1"/>
                </symbol>
                <symbol id="icon-file-txt" viewBox="0 0 32 32">
                  <use href="#icon-file"/>
                  <g stroke="#000" strokeWidth="1" strokeLinecap="square">
                    <path d="M9 13.5h14"/>
                    <path d="M9 17.5h14"/>
                    <path d="M9 21.5h11"/>
                  </g>
                  <g fill="#000">
                    <rect x="9" y="9" width="2" height="2"/>
                    <rect x="12" y="9" width="2" height="2"/>
                    <rect x="15" y="9" width="2" height="2"/>
                  </g>
                </symbol>
                <symbol id="icon-file-about" viewBox="0 0 32 32">
                  <use href="#icon-file"/>
                  <g fill="#000">
                    {/* pixel portrait: head + shoulders */}
                    <rect x="13" y="11" width="6" height="6"/>
                    <path d="M10 25v-2h2v-2h8v2h2v2z"/>
                  </g>
                </symbol>
                <symbol id="icon-file-skills" viewBox="0 0 32 32">
                  <use href="#icon-file"/>
                  {/* lightning bolt to match the site logo */}
                  <path fill="#000" d="M18 9l-7 9h4l-2 8 8-11h-4l3-6z"/>
                </symbol>
                <symbol id="icon-folder" viewBox="0 0 32 32">
                  <path d="M3 9.5h9l2 3h15v15H3z" fill="#fff" stroke="#000" strokeWidth="1"/>
                  <path d="M3 9.5h9l2 3h15" fill="none" stroke="#000" strokeWidth="1"/>
                  <rect x="3" y="12.5" width="26" height="15" fill="#fff" stroke="#000" strokeWidth="1"/>
                </symbol>

                {/* Sun for dark mode toggle (light mode active) */}
                <symbol id="icon-sun" viewBox="0 0 16 16">
                  <rect x="7" y="0" width="2" height="2" fill="currentColor"/>
                  <rect x="7" y="14" width="2" height="2" fill="currentColor"/>
                  <rect x="0" y="7" width="2" height="2" fill="currentColor"/>
                  <rect x="14" y="7" width="2" height="2" fill="currentColor"/>
                  <rect x="3" y="3" width="2" height="2" fill="currentColor" transform="rotate(45 4 4)"/>
                  <rect x="11" y="11" width="2" height="2" fill="currentColor" transform="rotate(45 12 12)"/>
                  <rect x="3" y="11" width="2" height="2" fill="currentColor" transform="rotate(-45 4 12)"/>
                  <rect x="11" y="3" width="2" height="2" fill="currentColor" transform="rotate(-45 12 4)"/>
                  <rect x="5" y="5" width="6" height="6" fill="currentColor"/>
                </symbol>


              </defs>
            </svg>
            <EraSprite />
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
