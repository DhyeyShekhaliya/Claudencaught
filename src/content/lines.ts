// ✏️ Fun lines shown (and optionally spoken) on game moments.
// Replace / add your own Gujarati slang here — one is picked at random every time.
// Optional `audio`: drop an mp3 in public/audio/voice/ and reference it, e.g. "voice/pakdai-gayo.mp3".

export interface Line {
  text: string;
  audio?: string;
}

export const LINES: Record<string, Line[]> = {
  // a thief gets busted
  caught: [
    { text: "Jati reje! 👋" },
    { text: "Jati reje, chor bhai! 🦵" },
    { text: "Pakdai gayo! 😂" },
  ],
  // someone accused an innocent student
  falseAlarm: [
    { text: "Oo safed kapda! 🤡" },
    { text: "Oo safed kapda, aa to nirdosh che!" },
    { text: "Su kare che bhai? 🤡" },
  ],
  // you got pickpocketed
  robbed: [
    { text: "Oo safed kapda, mara credits kya?! 😭" },
    { text: "Mara credits kya gaya?! 😭" },
    { text: "Aa shu thayu?!" },
    { text: "Koike haath maryo! 💸" },
  ],
  // round start (role reveal)
  roundStart: [{ text: "Hello friends! 😎", audio: "voice/hello-friends.mp3" }],
  // QR leak event
  qrLeak: [
    { text: "Hello friends! QR leak thai gayo! 📲", audio: "voice/hello-friends.mp3" },
    { text: "Bhaago! QR leak thai gayo! 📲" },
    { text: "Jaldi karo, jaldi! Group ma QR aavi gayo!" },
  ],
  chai: [{ text: "Chai peelo, pachi pakadjo ☕" }, { text: "Chai break! Badha ubha raho!" }],
  trapped: [{ text: "Dhokla ma fasai gayo! 🟨" }, { text: "Dhokla jevo naram, pan chhodse nahi!" }],
  studentsWin: [{ text: "Jalsa karo! 🎉" }, { text: "Credits apna che! 🎓" }],
  thievesWin: [{ text: "Chor jeetya, credits gaya 😭" }, { text: "Bhai e to badhu lai gaya!" }],
  // what cartoon-Jensen says before the kick
  jensen: [
    { text: "The more you steal, the more I kick." },
    { text: "Accelerated computing. Accelerated kicking." },
    { text: "This thief is not CUDA-compatible." },
    { text: "Leather jacket on. Boot loaded." },
  ],
};

export function pickLine(key: keyof typeof LINES | string): Line {
  const list = LINES[key] ?? [{ text: "" }];
  return list[Math.floor(Math.random() * list.length)];
}
