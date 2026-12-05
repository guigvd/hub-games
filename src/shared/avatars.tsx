import { memo } from "react";

export const MAXP = 8;
export const AVN = ["Gato", "Cachorro", "Panda", "Raposa", "Coruja", "Sapo", "Robô", "Alien"];
const SHIRT = ["#3E63DD", "#D6409F", "#12A594", "#D9480F", "#8E4EC6", "#2B9A66", "#A15C07", "#0E7490"];
const FACES: string[] = [
 "<path d=\"M18 22 L19 5 L31 14 Z\" fill=\"#F2A03D\"/><path d=\"M46 22 L45 5 L33 14 Z\" fill=\"#F2A03D\"/><path d=\"M21 17 L21.5 10 L27 14 Z\" fill=\"#F7B7C3\"/><path d=\"M43 17 L42.5 10 L37 14 Z\" fill=\"#F7B7C3\"/><circle cx=\"32\" cy=\"29\" r=\"15\" fill=\"#F2A03D\"/><circle cx=\"26\" cy=\"27\" r=\"2.2\" fill=\"#1B1A2E\"/><circle cx=\"38\" cy=\"27\" r=\"2.2\" fill=\"#1B1A2E\"/><path d=\"M30 32 L34 32 L32 34.5 Z\" fill=\"#E8758F\"/><path d=\"M32 34.5 Q29 38 26 36 M32 34.5 Q35 38 38 36\" stroke=\"#1B1A2E\" stroke-width=\"1.2\" fill=\"none\" stroke-linecap=\"round\"/><path d=\"M20 31 L12 30 M20 34 L12 35 M44 31 L52 30 M44 34 L52 35\" stroke=\"#1B1A2E\" stroke-width=\"1\" stroke-linecap=\"round\"/>",
 "<ellipse cx=\"16\" cy=\"29\" rx=\"6\" ry=\"12\" fill=\"#7A4B2A\" transform=\"rotate(12 16 29)\"/><ellipse cx=\"48\" cy=\"29\" rx=\"6\" ry=\"12\" fill=\"#7A4B2A\" transform=\"rotate(-12 48 29)\"/><circle cx=\"32\" cy=\"28\" r=\"15\" fill=\"#C9935F\"/><ellipse cx=\"32\" cy=\"34\" rx=\"8\" ry=\"6\" fill=\"#F0D9BC\"/><circle cx=\"26\" cy=\"25\" r=\"2.2\" fill=\"#1B1A2E\"/><circle cx=\"38\" cy=\"25\" r=\"2.2\" fill=\"#1B1A2E\"/><ellipse cx=\"32\" cy=\"31.5\" rx=\"3\" ry=\"2.2\" fill=\"#1B1A2E\"/><path d=\"M32 33.5 V36 M28.5 37 Q32 40 35.5 37\" stroke=\"#1B1A2E\" stroke-width=\"1.2\" fill=\"none\" stroke-linecap=\"round\"/>",
 "<circle cx=\"19\" cy=\"15\" r=\"6\" fill=\"#23233A\"/><circle cx=\"45\" cy=\"15\" r=\"6\" fill=\"#23233A\"/><circle cx=\"32\" cy=\"28\" r=\"15\" fill=\"#FFFFFF\" stroke=\"#23233A\" stroke-width=\"1.5\"/><ellipse cx=\"25.5\" cy=\"27\" rx=\"4\" ry=\"5\" fill=\"#23233A\" transform=\"rotate(20 25.5 27)\"/><ellipse cx=\"38.5\" cy=\"27\" rx=\"4\" ry=\"5\" fill=\"#23233A\" transform=\"rotate(-20 38.5 27)\"/><circle cx=\"26\" cy=\"26.5\" r=\"1.4\" fill=\"#fff\"/><circle cx=\"38\" cy=\"26.5\" r=\"1.4\" fill=\"#fff\"/><ellipse cx=\"32\" cy=\"33\" rx=\"2.8\" ry=\"2\" fill=\"#23233A\"/><path d=\"M29 36.5 Q32 39 35 36.5\" stroke=\"#23233A\" stroke-width=\"1.2\" fill=\"none\" stroke-linecap=\"round\"/>",
 "<path d=\"M17 24 L17 6 L30 15 Z\" fill=\"#E8692B\"/><path d=\"M47 24 L47 6 L34 15 Z\" fill=\"#E8692B\"/><path d=\"M17 12 L17 6 L22 9 Z\" fill=\"#23233A\"/><path d=\"M47 12 L47 6 L42 9 Z\" fill=\"#23233A\"/><circle cx=\"32\" cy=\"29\" r=\"15\" fill=\"#E8692B\"/><path d=\"M17 32 Q32 52 47 32 Q40 40 32 40 Q24 40 17 32 Z\" fill=\"#FFF3E6\"/><circle cx=\"26\" cy=\"27\" r=\"2.1\" fill=\"#1B1A2E\"/><circle cx=\"38\" cy=\"27\" r=\"2.1\" fill=\"#1B1A2E\"/><ellipse cx=\"32\" cy=\"35\" rx=\"2.6\" ry=\"2\" fill=\"#1B1A2E\"/>",
 "<path d=\"M17 20 L19 6 L28 14 Z\" fill=\"#7A5A3A\"/><path d=\"M47 20 L45 6 L36 14 Z\" fill=\"#7A5A3A\"/><circle cx=\"32\" cy=\"28\" r=\"15\" fill=\"#9A7650\"/><circle cx=\"25\" cy=\"26\" r=\"7\" fill=\"#FFF7E0\"/><circle cx=\"39\" cy=\"26\" r=\"7\" fill=\"#FFF7E0\"/><circle cx=\"25\" cy=\"26\" r=\"3.2\" fill=\"#1B1A2E\"/><circle cx=\"39\" cy=\"26\" r=\"3.2\" fill=\"#1B1A2E\"/><circle cx=\"26\" cy=\"25\" r=\"1\" fill=\"#fff\"/><circle cx=\"40\" cy=\"25\" r=\"1\" fill=\"#fff\"/><path d=\"M29.5 32 L34.5 32 L32 37 Z\" fill=\"#F2B632\"/>",
 "<ellipse cx=\"32\" cy=\"30\" rx=\"16\" ry=\"13\" fill=\"#5DBB5A\"/><circle cx=\"22\" cy=\"17\" r=\"7\" fill=\"#5DBB5A\"/><circle cx=\"42\" cy=\"17\" r=\"7\" fill=\"#5DBB5A\"/><circle cx=\"22\" cy=\"17\" r=\"4.5\" fill=\"#fff\"/><circle cx=\"42\" cy=\"17\" r=\"4.5\" fill=\"#fff\"/><circle cx=\"22.5\" cy=\"17.5\" r=\"2.2\" fill=\"#1B1A2E\"/><circle cx=\"41.5\" cy=\"17.5\" r=\"2.2\" fill=\"#1B1A2E\"/><path d=\"M21 33 Q32 41 43 33\" stroke=\"#1B1A2E\" stroke-width=\"1.6\" fill=\"none\" stroke-linecap=\"round\"/><circle cx=\"29\" cy=\"28\" r=\"1\" fill=\"#2E7D32\"/><circle cx=\"35\" cy=\"28\" r=\"1\" fill=\"#2E7D32\"/>",
 "<line x1=\"32\" y1=\"6\" x2=\"32\" y2=\"14\" stroke=\"#7B8794\" stroke-width=\"2\"/><circle cx=\"32\" cy=\"6\" r=\"3\" fill=\"#E5484D\"/><rect x=\"17\" y=\"14\" width=\"30\" height=\"26\" rx=\"6\" fill=\"#B8C4CE\" stroke=\"#5B6770\" stroke-width=\"1.5\"/><rect x=\"22\" y=\"21\" width=\"8\" height=\"7\" rx=\"2\" fill=\"#38BDF8\"/><rect x=\"34\" y=\"21\" width=\"8\" height=\"7\" rx=\"2\" fill=\"#38BDF8\"/><rect x=\"24\" y=\"32\" width=\"16\" height=\"4\" rx=\"1.5\" fill=\"#5B6770\"/><path d=\"M27 32 V36 M32 32 V36 M37 32 V36\" stroke=\"#B8C4CE\" stroke-width=\"1\"/><rect x=\"13\" y=\"22\" width=\"4\" height=\"10\" rx=\"2\" fill=\"#7B8794\"/><rect x=\"47\" y=\"22\" width=\"4\" height=\"10\" rx=\"2\" fill=\"#7B8794\"/>",
 "<line x1=\"26\" y1=\"9\" x2=\"22\" y2=\"3\" stroke=\"#7ED88A\" stroke-width=\"2\"/><circle cx=\"21.5\" cy=\"2.5\" r=\"2\" fill=\"#7ED88A\"/><line x1=\"38\" y1=\"9\" x2=\"42\" y2=\"3\" stroke=\"#7ED88A\" stroke-width=\"2\"/><circle cx=\"42.5\" cy=\"2.5\" r=\"2\" fill=\"#7ED88A\"/><ellipse cx=\"32\" cy=\"26\" rx=\"15\" ry=\"18\" fill=\"#7ED88A\"/><ellipse cx=\"25\" cy=\"27\" rx=\"4.5\" ry=\"6.5\" fill=\"#1B1A2E\" transform=\"rotate(-18 25 27)\"/><ellipse cx=\"39\" cy=\"27\" rx=\"4.5\" ry=\"6.5\" fill=\"#1B1A2E\" transform=\"rotate(18 39 27)\"/><circle cx=\"23.5\" cy=\"25\" r=\"1.2\" fill=\"#fff\"/><circle cx=\"37.5\" cy=\"25\" r=\"1.2\" fill=\"#fff\"/><path d=\"M28 38 Q32 41 36 38\" stroke=\"#1B1A2E\" stroke-width=\"1.4\" fill=\"none\" stroke-linecap=\"round\"/>"
];

function markup(i: number): string {
  const n = i >= 0 && i < MAXP ? i | 0 : 0;
  return `<path d="M6 64 C6 49 19 43 32 43 C45 43 58 49 58 64 Z" fill="${SHIRT[n]}"/>${FACES[n]}`;
}

/** Avatar em SVG simples. */
export const Avatar = memo(function Avatar({ i }: { i: number }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: markup(i) }}
    />
  );
});
