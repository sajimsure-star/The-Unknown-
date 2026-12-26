import corridorBg from '../assets/images/horror_corridor_bg_1798059540643.jpg';
import doorOneCellar from '../assets/images/door_one_cellar_1798059536296.jpg';
import doorTwoAsylum from '../assets/images/door_two_asylum_1798059537631.jpg';
import doorThreeOak from '../assets/images/door_three_oak_1798059537772.jpg';
import doorFourMorgue from '../assets/images/door_four_morgue_1798059538237.jpg';
import doorFiveCrypt from '../assets/images/door_five_crypt_1798059537433.jpg';

export interface DoorVideoSource {
  src: string;
  type: string;
}

export interface HauntedDoor {
  id: number;
  numeral: string;
  title: string;
  whisper: string;
  image: string;
  imageAlt: string;
  accentGlow: string;
  flickerDelay: string;
  videoKind: 'youtube' | 'mp4' | 'webm';
  videoUrl: string;
  videoTitle: string;
  videoSources?: DoorVideoSource[];
  fallbackEmbedUrl?: string;
}

export const CORRIDOR_BACKDROP = corridorBg;

export const HAUNTED_DOORS: HauntedDoor[] = [
  {
    id: 1,
    numeral: 'DOOR I',
    title: 'The Cellar',
    whisper: 'Something scrapes gently beneath the iron latch.',
    image: doorOneCellar,
    imageAlt: 'Heavy rusted iron cellar door standing in a dark crimson-lit corridor',
    accentGlow: 'rgba(184, 15, 24, 0.55)',
    flickerDelay: '0s',
    videoKind: 'youtube',
    videoUrl: 'https://www.youtube.com/embed/6aV8V8lD9kE?autoplay=1&rel=0&modestbranding=1',
    videoTitle: 'THE UNKNOWN — Door I: The Cellar',
  },
  {
    id: 2,
    numeral: 'DOOR II',
    title: 'The Asylum Wing',
    whisper: 'The hallway beyond has been sealed since 1948.',
    image: doorTwoAsylum,
    imageAlt: 'Peeling painted steel asylum door with a frosted narrow observation window',
    accentGlow: 'rgba(166, 20, 28, 0.5)',
    flickerDelay: '1.1s',
    videoKind: 'youtube',
    videoUrl: 'https://www.youtube.com/embed/j7S9vK2S7fM?autoplay=1&rel=0&modestbranding=1',
    videoTitle: 'THE UNKNOWN — Door II: The Asylum Wing',
  },
  {
    id: 3,
    numeral: 'DOOR III',
    title: 'The Black Oak',
    whisper: 'Knock twice only if you wish to be heard inside.',
    image: doorThreeOak,
    imageAlt: 'Aged carved black oak door covered in claw marks inside a gothic archway',
    accentGlow: 'rgba(198, 22, 30, 0.52)',
    flickerDelay: '0.5s',
    videoKind: 'youtube',
    videoUrl: 'https://www.youtube.com/embed/7c_H8X5N3xY?autoplay=1&rel=0&modestbranding=1',
    videoTitle: 'THE UNKNOWN — Door III: The Black Oak',
  },
  {
    id: 4,
    numeral: 'DOOR IV',
    title: 'The Cold Morgue',
    whisper: 'Cold air escapes even when the frame is shut tight.',
    image: doorFourMorgue,
    imageAlt: 'Weathered steel morgue door with rusted bolts under dim red emergency light',
    accentGlow: 'rgba(176, 16, 26, 0.58)',
    flickerDelay: '1.7s',
    videoKind: 'webm',
    videoUrl: 'https://upload.wikimedia.org/wikipedia/commons/7/78/Nosferatu_%281922%29.webm',
    videoTitle: 'Nosferatu (1922) — Door IV: The Cold Morgue',
    videoSources: [
      {
        src: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/78/Nosferatu_%281922%29.webm/Nosferatu_%281922%29.webm.480p.vp9.webm',
        type: 'video/webm',
      },
      {
        src: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/78/Nosferatu_%281922%29.webm/Nosferatu_%281922%29.webm.360p.vp9.webm',
        type: 'video/webm',
      },
      {
        src: 'https://upload.wikimedia.org/wikipedia/commons/7/78/Nosferatu_%281922%29.webm',
        type: 'video/webm',
      },
    ],
  },
  {
    id: 5,
    numeral: 'DOOR V',
    title: 'The Crypt',
    whisper: 'Never linger after the fifth hinge begins to turn.',
    image: doorFiveCrypt,
    imageAlt: 'Stone crypt door wrapped in dark rusted chains beneath a vaulted arch',
    accentGlow: 'rgba(205, 18, 28, 0.6)',
    flickerDelay: '0.8s',
    videoKind: 'youtube',
    videoUrl: 'https://www.youtube.com/embed/mE4lP0zK6zA?autoplay=1&rel=0&modestbranding=1',
    videoTitle: 'THE UNKNOWN — Door V: The Crypt',
  },
];
