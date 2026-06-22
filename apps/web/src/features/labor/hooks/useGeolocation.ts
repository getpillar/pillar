import { useState, useEffect } from "react";

export interface GeolocationState {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  error: string | null;
  loading: boolean;
}

export function useGeolocation() {
  const [state, setState] = useState<GeolocationState>({
    latitude: null,
    longitude: null,
    accuracy: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    if (!navigator.geolocation) {
      setState((s) => ({
        ...s,
        error: "Geolocation is not supported by your browser",
        loading: false,
      }));
      return;
    }

    let isMounted = true;

    const onSuccess = (position: GeolocationPosition) => {
      if (isMounted) {
        setState({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          error: null,
          loading: false,
        });
      }
    };

    const onError = (error: GeolocationPositionError) => {
      if (isMounted) {
        setState((s) => ({ ...s, error: error.message, loading: false }));
      }
    };

    // Use watchPosition to get continuous updates
    const watcherId = navigator.geolocation.watchPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0,
    });

    return () => {
      isMounted = false;
      navigator.geolocation.clearWatch(watcherId);
    };
  }, []);

  return state;
}
