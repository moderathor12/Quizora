import { create } from 'zustand';
import { getSavedLocale, saveLocale } from '../services/viewer-bridge';

type ViewerScreen = 'home' | 'mode_select' | 'history';

interface ViewerUIState {
  screen: ViewerScreen;
  isDragOver: boolean;
  isLoading: boolean;
  loadError: string | null;
  locale: 'en' | 'az';
  setScreen: (s: ViewerScreen) => void;
  setDragOver: (v: boolean) => void;
  setLoading: (v: boolean) => void;
  setLoadError: (e: string | null) => void;
  setLocale: (l: 'en' | 'az') => void;
}

export const useViewerStore = create<ViewerUIState>((set) => ({
  screen: 'home',
  isDragOver: false,
  isLoading: false,
  loadError: null,
  locale: getSavedLocale(),
  setScreen: (screen) => set({ screen }),
  setDragOver: (isDragOver) => set({ isDragOver }),
  setLoading: (isLoading) => set({ isLoading }),
  setLoadError: (loadError) => set({ loadError }),
  setLocale: (locale) => {
    saveLocale(locale);
    set({ locale });
  },
}));
