import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { searchTarget } from '@/lib/links';
import { consumeSharedLink } from '@/lib/native';

/**
 * Opens links that arrive from outside the app. On Android the manifest claims
 * YouTube, TikTok and Instagram links, so tapping one in another app lands
 * here instead of a browser. Links shared through the system share sheet are
 * picked up too. On the web the same works through `?url=…`, which is useful
 * for shortcuts and desktop launchers.
 */
export function DeepLinkHandler() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let disposed = false;
    const removers: Array<() => void> = [];

    const open = (incoming: string | null | undefined) => {
      if (!incoming || disposed) return;
      navigate(searchTarget(incoming), { replace: true });
    };

    const consumeShared = () => {
      void consumeSharedLink()
        .then(({ url }) => open(url))
        .catch(() => undefined);
    };

    void App.addListener('appUrlOpen', ({ url }) => open(url)).then((listener) => {
      if (disposed) void listener.remove();
      else removers.push(() => void listener.remove());
    });

    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) consumeShared();
    }).then((listener) => {
      if (disposed) void listener.remove();
      else removers.push(() => void listener.remove());
    });

    void App.getLaunchUrl()
      .then((launch) => open(launch?.url))
      .catch(() => undefined);

    consumeShared();

    return () => {
      disposed = true;
      for (const remove of removers) remove();
    };
  }, [navigate]);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    if (location.pathname !== '/') return;

    const params = new URLSearchParams(location.search);
    const incoming = params.get('url') ?? params.get('open');
    if (!incoming) return;

    const target = searchTarget(incoming);
    if (target !== '/') navigate(target, { replace: true });
  }, [location.pathname, location.search, navigate]);

  return null;
}
