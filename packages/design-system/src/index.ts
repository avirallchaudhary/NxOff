export type ThemeMode = 'light' | 'dark' | 'system';

export interface NxOffTheme {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentText: string;
  userBubble: string;
  userBubbleText: string;
  aiBubble: string;
  aiBubbleText: string;
  danger: string;
  warning: string;
  success: string;
}

export const lightTheme: NxOffTheme = {
  isDark: false,
  background: '#F7F8F6',
  surface: '#FFFFFF',
  surfaceElevated: '#EEF1ED',
  border: '#DFE3DD',
  textPrimary: '#161917',
  textSecondary: '#5A625D',
  accent: '#4D6B59',
  accentText: '#FFFFFF',
  userBubble: '#4D6B59',
  userBubbleText: '#FFFFFF',
  aiBubble: '#FFFFFF',
  aiBubbleText: '#161917',
  danger: '#B84242',
  warning: '#9A6B25',
  success: '#3E6B50',
};

export const darkTheme: NxOffTheme = {
  isDark: true,
  background: '#111312',
  surface: '#1A1D1B',
  surfaceElevated: '#232825',
  border: '#2D332F',
  textPrimary: '#F0F2F0',
  textSecondary: '#9CA6A0',
  accent: '#7A9E87',
  accentText: '#0E1210',
  userBubble: '#3A5344',
  userBubbleText: '#F4F7F5',
  aiBubble: '#1A1D1B',
  aiBubbleText: '#F0F2F0',
  danger: '#D96B6B',
  warning: '#D49A45',
  success: '#7A9E87',
};

export function resolveTheme(mode: ThemeMode, systemScheme: 'light' | 'dark' | null | undefined): NxOffTheme {
  const effective = mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : mode;
  return effective === 'dark' ? darkTheme : lightTheme;
}
