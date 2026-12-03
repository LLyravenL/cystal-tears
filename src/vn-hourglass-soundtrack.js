// User-selected PS2 gamerip: https://downloads.khinsider.com/game-soundtracks/album/natsuiro-no-sunadokei-ps2-gamerip-2002
// Links are the source's published MP3 URLs, not files bundled with the site.
// The third-party host can change or restrict access at any time.
const ROOT = 'https://vgmtreasurechest.com/soundtracks/natsuiro-no-sunadokei-ps2-gamerip-2002';
const paths = [
  'cbypdyhr','lenegtzp','dunjdquz','qffizxob','reumbtqx','pgnulvul','xfjevpll','wyecvyhn','uihkgycn','ibilfsxj',
  'cjqaevpl','lxgoyajs','lelshhqf','dbylktla','uwakzsrf','yeyhnvpn','vpkhecwb','sjsldige','flqvfrri','pbnlqxoc',
  'usdqrkdj','kxjcimhc','qxqjazwi','zadpnxxv','mvvnejew','ujlbypec','yjytuuoj','eteteqqh','oyzblasn','klavbush',
  'hnukqabj','pxrsmfta','yrnpkhff','iafwtgwq','qezkdlvs','dpntfwsx','jeulxbrc','niaeuluo',
];
export const HOURGLASS_SOUNDTRACK = Object.freeze(paths.map((path, i) => `${ROOT}/${path}/${String(i + 1).padStart(2, '0')}.mp3`));
