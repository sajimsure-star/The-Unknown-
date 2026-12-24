export type VideoKind = 'mp4' | 'webm' | 'youtube';

export interface VideoSourceOption {
  src: string;
  type: string;
}

export interface HauntedDoor {
  id: number;
  numeral: string;
  title: string;
  videoTitle?: string;
  whisper: string;
  image: string;
  imageAlt: string;
  videoKind: VideoKind;
  videoUrl: string;
  videoSources?: VideoSourceOption[];
  fallbackEmbedUrl?: string;
  accentGlow: string;
  flickerDelay: string;
}

export const CORRIDOR_BACKDROP = '/src/assets/images/horror_corridor_bg_1798059540643.jpg';

export const HAUNTED_DOORS: HauntedDoor[] = [
  {
    id: 1,
    numeral: 'Door I',
    title: 'The Iron Cellar',
    whisper: 'Chains dragged across wet stone.',
    image: '/src/assets/images/door_one_cellar_1798059536296.jpg',
    imageAlt: 'Rusted iron-plated basement cellar door scarred with deep claw marks, chains, and a red glow underneath',
    videoKind: 'mp4',
    // Direct media stream extracted from https://pin.it/3n6gIf7lq (Pin 1003176885760079576)
    videoUrl: 'https://v1.pinimg.com/videos/iht/expMp4/8a/ac/b0/8aacb05ed218d358f21ea429beca16a5_720w.mp4',
    fallbackEmbedUrl: 'https://assets.pinterest.com/ext/embed.html?id=1003176885760079576',
    accentGlow: 'rgba(185, 16, 24, 0.52)',
    flickerDelay: '0s',
  },
  {
    id: 2,
    numeral: 'Door II',
    title: 'The Asylum Ward',
    whisper: 'Something watches through the glass.',
    image: '/src/assets/images/door_two_asylum_1798059537631.jpg',
    imageAlt: 'Decayed abandoned asylum door with peeling grey paint and a faint pale face behind cracked wire glass',
    videoKind: 'youtube',
    // Assigned URL: https://youtu.be/OFYDiMe8wSo?si=3CjwL8PHRhHuM4XG
    videoUrl: 'https://www.youtube.com/embed/OFYDiMe8wSo?autoplay=1&rel=0&playsinline=1&modestbranding=1',
    accentGlow: 'rgba(155, 24, 30, 0.44)',
    flickerDelay: '1.8s',
  },
  {
    id: 3,
    numeral: 'Door III',
    title: 'The Weeping Oak',
    whisper: 'Scratched raw from the inside.',
    image: '/src/assets/images/door_three_oak_1798059537772.jpg',
    imageAlt: 'Ancient rotting oak mansion door carved with frantic fingernail scratches and a dark bronze horned knocker',
    videoKind: 'youtube',
    // Assigned URL: https://youtu.be/aSLFuSZ4B5U?si=O2bWRviuj2IRdbAV
    videoUrl: 'https://www.youtube.com/embed/aSLFuSZ4B5U?autoplay=1&rel=0&playsinline=1&modestbranding=1',
    accentGlow: 'rgba(168, 18, 26, 0.46)',
    flickerDelay: '3.2s',
  },
  {
    id: 4,
    numeral: 'Door IV',
    title: 'The Cold Morgue',
    videoTitle: 'Nosferatu (1922)',
    whisper: 'Handprints frozen to the steel.',
    image: '/src/assets/images/door_four_morgue_1798059538237.jpg',
    imageAlt: 'Frosted stainless steel mortuary vault door covered in dark condensation and smeared handprints',
    videoKind: 'webm',
    // Verified live Wikimedia Commons transcoded stream for https://commons.wikimedia.org/wiki/File:Nosferatu_(1922).webm
    // Note: Wikimedia's actual hash path is /7/78/ (the /9/97/ path returned HTTP 404).
    videoUrl: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/78/Nosferatu_%281922%29.webm/Nosferatu_%281922%29.webm.720p.vp9.webm',
    videoSources: [
      {
        src: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/78/Nosferatu_%281922%29.webm/Nosferatu_%281922%29.webm.720p.vp9.webm',
        type: 'video/webm; codecs="vp9, opus"',
      },
      {
        src: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/78/Nosferatu_%281922%29.webm/Nosferatu_%281922%29.webm.480p.vp9.webm',
        type: 'video/webm; codecs="vp9, opus"',
      },
      {
        src: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/78/Nosferatu_%281922%29.webm/Nosferatu_%281922%29.webm.360p.mpeg4.mov',
        type: 'video/quicktime',
      },
    ],
    accentGlow: 'rgba(148, 22, 32, 0.44)',
    flickerDelay: '0.9s',
  },
  {
    id: 5,
    numeral: 'Door V',
    title: 'The Final Crypt',
    whisper: 'It is already standing ajar.',
    image: '/src/assets/images/door_five_crypt_1798059537433.jpg',
    imageAlt: 'Monolithic charred black wood crypt door etched with sharp marks and glowing deep blood-red through a vertical crack',
    videoKind: 'youtube',
    // Assigned URL: https://youtu.be/Uv1pbQMnxn8?si=d3H_WJNqbd23gxPe
    videoUrl: 'https://www.youtube.com/embed/Uv1pbQMnxn8?autoplay=1&rel=0&playsinline=1&modestbranding=1',
    accentGlow: 'rgba(218, 18, 28, 0.62)',
    flickerDelay: '2.4s',
  },
];
