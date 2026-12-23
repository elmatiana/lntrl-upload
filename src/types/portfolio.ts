export type SkillGroup = {
  title: string;
  items: string[];
};

export type LyricLine = {
  time: number;
  text: string;
};

export type TrackItem = {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  cover?: string;
  embedId: string;
  lyrics?: LyricLine[];
};

export type PlaylistData = {
  title: string;
  artist?: string;
  embedId: string;
  tracks?: TrackItem[];
};

export type ProjectSpec = {
  value: string;
  unit?: string;
  label: string;
};

export type ProjectItem = {
  id: string;
  title: string;
  category: string;
  description: string;
  tags: string[];
  url: string;
  image?: string;
  specs?: ProjectSpec[];
  badge?: string;
  live?: boolean;
};

export type ProfileData = {
  name: string;
  title: string;
  location: string;
  hobbies: string[];
  summary: string;
  intro: string;
  philosophy: string;
  availability: string;
  skillGroups: SkillGroup[];
  projects?: ProjectItem[];
  contacts: Array<{
    label: string;
    handle?: string;
    href: string;
    platform?: "github" | "whatsapp" | "email";
  }>;
  playlist: PlaylistData;
};

export type SiteConfig = {
  siteUrl: string;
  locale: string;
  seoTitle: string;
  seoDescription: string;
  ogImage?: string;
};

export type SeoMetadata = {
  canonical: string;
  title: string;
  description: string;
  ogImage?: string;
};
