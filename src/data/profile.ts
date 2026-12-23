import type { ProfileData } from "../types/portfolio";

export const profile: ProfileData = {
  name: "lntrl",
  title: "Junior Fullstack Developer",
  location: "Kebumen, Jawa Tengah",
  hobbies: ["Membaca manga", "Bermain game"],
  summary:
    "Hai, saya linaturial, seorang developer fullstack junior yang masih belajar, saya berumur 16 tahun dan jika ingin merekomendasikan manga romcom silahkan pergi ke kontak, siap ku tampung!",
  intro:
    "Hai, saya linaturial, seorang developer fullstack junior yang masih belajar, saya berumur 16 tahun dan jika ingin merekomendasikan manga romcom silahkan pergi ke kontak, siap ku tampung!",
  philosophy:
    "sebenarnya saya orangnya pemalas jarang produktif dalam ngoding",
  availability:
    "Punya ide project seru, tawaran kolaborasi, atau sekadar ingin menyapa? Tulis pesanmu, lipat jadi pesawat kertas, dan terbangkan langsung.",
  skillGroups: [
    {
      title: "Backend",
      items: ["Node.js", "Express.js", "ElysiaJS", "Golang", "Python", "Java"]
    },
    {
      title: "Frontend",
      items: ["Next.js", "Tailwind CSS", "JavaScript", "TypeScript", "Astro"]
    },
    {
      title: "Animations",
      items: ["GSAP", "Framer Motion", "anime.js", "Three.js"]
    }
  ],
  projects: [
    {
      id: "01",
      title: "Cloud Archive",
      category: "Cloud Storage",
      description:
        "Layanan berbagi file instan tanpa login dengan streaming chunk 19 MB dan penghapusan otomatis terjadwal.",
      tags: ["Go", "Astro", "Streaming"],
      url: "https://upload.lntrl.dev",
      image: "/projects/cloud-archive.webp",
      specs: [
        { value: "300", unit: "MB", label: "Batas file" },
        { value: "19", unit: "MB", label: "Chunk stream" },
        { value: "0", label: "Login" }
      ],
      live: true
    },
    {
      id: "02",
      title: "Amytl Translator",
      category: "Manga Translation",
      description:
        "Studio terjemahan manga, manhwa, dan manhua di browser: deteksi balon, OCR, terjemahan AI, hapus lettering, lalu typeset ulang — setiap langkah bisa diedit.",
      tags: ["Astro", "Canvas", "OCR", "Inpainting"],
      url: "https://amytl.us.ci",
      image: "/projects/amytl.webp",
      specs: [
        { value: "05", label: "Tahap" },
        { value: "2000", unit: "PX", label: "Sisi terpanjang" },
        { value: "04", label: "Provider" }
      ],
      live: true
    }
  ],
  contacts: [
    {
      label: "GitHub",
      handle: "@Aureels",
      href: "https://github.com/Aureels",
      platform: "github"
    },
    {
      label: "WhatsApp",
      handle: "+62 859-0037-0695",
      href: "https://wa.me/6285900370695",
      platform: "whatsapp"
    },
    {
      label: "Email",
      handle: "aureels@lntrl.dev",
      href: "mailto:aureels@lntrl.dev",
      platform: "email"
    }
  ],
  playlist: {
    title: "u weren't here i really miss you",
    artist: "Cult Member",
    embedId: "61iJknbAXSuBflDz3vSQ0b",
    tracks: [
      {
        title: "u weren't here i really miss you",
        artist: "Cult Member",
        album: "U Weren't Here I Really Miss You",
        duration: 160,
        cover: "/covers/61iJknbAXSuBflDz3vSQ0b.webp",
        embedId: "61iJknbAXSuBflDz3vSQ0b",
        lyrics: [
          { time: 0, text: "♪ Intro — U Weren't Here I Really Miss You ♪" },
          { time: 16.33, text: "Ay-ay-ay-ay-ay-ay" },
          { time: 20.64, text: "Ooh-ee-ooh" },
          { time: 24.04, text: "Ay-ay-ay-ay-ay-ay" },
          { time: 28.34, text: "Ooh-ee-ooh" },
          { time: 31.5, text: "Let's take a walk by the ocean" },
          { time: 35.5, text: "Bare-feet on the shore" },
          { time: 39.39, text: "I've been waiting for so long" },
          { time: 42.97, text: "And I can't wait anymore" },
          { time: 46.66, text: "Oh, oh, whoa, oh, whoa, oh, whoa" },
          { time: 54.44, text: "Oh, oh, whoa, oh, whoa, oh, whoa" },
          { time: 78.65, text: "Ay-ay-ay-ay-ay-ay" },
          { time: 86.45, text: "Ay-ay-ay-ay-ay-ay" },
          { time: 90.72, text: "Ooh-ee-ooh" },
          { time: 93.88, text: "Let's take a walk by the ocean" },
          { time: 97.89, text: "Bare-feet on the shore" },
          { time: 101.8, text: "I've been waiting for so long" },
          { time: 105.44, text: "And I can't wait anymore" },
          { time: 109.11, text: "Oh, oh, whoa, oh, whoa, oh, whoa" },
          { time: 116.87, text: "Oh, oh, whoa, oh, whoa, oh, whoa" },
          { time: 124.67, text: "Under a latin moon" },
          { time: 128.07, text: "I'll be dancin' all night with you" },
          { time: 133.27, text: "Ay-ay-ay-ay-ay-ay" },
          { time: 137.54, text: "Ooh-ee-ooh" },
          { time: 141.0, text: "Ay-ay-ay-ay-ay-ay" },
          { time: 145.44, text: "Ooh-ee-ooh" },
          { time: 148.6, text: "Let's take a walk by the ocean" },
          { time: 152.62, text: "Bare-feet on the shore" },
          { time: 156.64, text: "I've been waiting for so long" }
        ]
      },
      {
        title: "i love u. (slowed + reverb)",
        artist: "wiv",
        album: "i love u. (extras)",
        duration: 132,
        cover: "/covers/1gCpf5jhAqegPJeXG0BCn5.webp",
        embedId: "1gCpf5jhAqegPJeXG0BCn5",
        lyrics: [
          { time: 0, text: "♪ Ambient Lo-Fi Intro — wiv ♪" },
          { time: 12, text: "Distant echoes in the midnight haze..." },
          { time: 24, text: "\"i love u.\" — whispered through the reverb" },
          { time: 38, text: "Hypnotic outsiders pulse & warm sub-bass" },
          { time: 54, text: "Lost in late-night memories of you" },
          { time: 72, text: "\"i love u...\" (slowed vocal refrain)" },
          { time: 92, text: "Drifting through the quiet disappearance" },
          { time: 112, text: "♪ Fading synthwave outro ♪" }
        ]
      },
      {
        title: "starly",
        artist: "LONOWN, riserayss",
        album: "starly",
        duration: 135,
        cover: "/covers/5mdNm7u0Ir3isz6rqdgjrq.webp",
        embedId: "5mdNm7u0Ir3isz6rqdgjrq",
        lyrics: [
          { time: 0, text: "♪ Atmospheric Witch-House / Wave Intro ♪" },
          { time: 14, text: "Crystalline synth arpeggios rising..." },
          { time: 28, text: "Heavy sidechained bass & starlight drift" },
          { time: 45, text: "Floating across the neon night sky" },
          { time: 64, text: "♪ Etherealchopped vocal textures ♪" },
          { time: 82, text: "Full wave drop — LONOWN × riserayss" },
          { time: 104, text: " lingering starlight resonance..." },
          { time: 120, text: "♪ Outro fade into silence ♪" }
        ]
      },
      {
        title: "addiction",
        artist: "LONOWN, Asenssia",
        album: "addiction",
        duration: 208,
        cover: "/covers/57APJu1T2SP0JFR94PKDfu.webp",
        embedId: "57APJu1T2SP0JFR94PKDfu",
        lyrics: [
          { time: 0, text: "♪ Intro — LONOWN & Asenssia ♪" },
          { time: 4.78, text: "I'm shattered, I'm breathing" },
          { time: 7.55, text: "In ruins shaped like you" },
          { time: 9.94, text: "Your name is all that's bleeding" },
          { time: 12.39, text: "A wound I'm falling through" },
          { time: 14.64, text: "The darkness wraps around me" },
          { time: 17.21, text: "The love I always knew" },
          { time: 19.69, text: "You my addiction I believe" },
          { time: 22.75, text: "And I promise you" },
          { time: 24.32, text: "I'm reaching through the night" },
          { time: 26.82, text: "Still searching for your lie" },
          { time: 29.44, text: "Your memory's holding tight" },
          { time: 31.78, text: "It pulls me back despite" },
          { time: 34.74, text: "Your shadow feels so true" },
          { time: 37.58, text: "No matter what I do" },
          { time: 39.54, text: "You my addiction I believe" },
          { time: 42.04, text: "And I promise you" },
          { time: 47.69, text: "I do" },
          { time: 51.99, text: "I promise you" },
          { time: 57.15, text: "I do" },
          { time: 61.94, text: "I promise you" },
          { time: 67.11, text: "I do" },
          { time: 71.93, text: "I promise you" },
          { time: 77.26, text: "I do" },
          { time: 81.46, text: "I promise you" },
          { time: 102.85, text: "I'm shattered, I'm breathing" },
          { time: 105.9, text: "In ruins shaped like you" },
          { time: 108.36, text: "Your name is all that's bleeding" },
          { time: 110.7, text: "A wound I'm falling through" },
          { time: 113.39, text: "The darkness wraps around me" },
          { time: 115.76, text: "The love I always knew" },
          { time: 118.18, text: "You my addiction I believe" },
          { time: 121.17, text: "And I promise you" },
          { time: 123.22, text: "I'm reaching through the night" },
          { time: 125.22, text: "Still searching for your lie" },
          { time: 127.57, text: "Your memory's holding tight" },
          { time: 129.97, text: "It pulls me back despite" },
          { time: 132.45, text: "Your shadow feels so true" },
          { time: 135.76, text: "No matter what I do" },
          { time: 138.12, text: "You my addiction I believe" },
          { time: 140.56, text: "And I promise you" },
          { time: 145.78, text: "I do" },
          { time: 150.47, text: "I promise you" },
          { time: 156.05, text: "I do" },
          { time: 160.13, text: "I promise you" },
          { time: 165.24, text: "I do" },
          { time: 169.9, text: "I promise you" },
          { time: 174.88, text: "I do" },
          { time: 179.74, text: "I promise you" }
        ]
      }
    ]
  }
};

export function getSkillCount(data: ProfileData): number {
  return data.skillGroups.reduce((count, group) => count + group.items.length, 0);
}
