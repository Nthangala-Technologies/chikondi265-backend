import { useCallback, useEffect, useState } from 'react';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { fetchAppVersion } from '@workspace/api-client-react';

type AppRelease = Awaited<ReturnType<typeof fetchAppVersion>>;

export type VersionGateState =
  | { kind: 'idle' | 'checking' | 'open' }
  | {
      kind: 'required';
      update: AppRelease;
      installedVersion: string;
      requiredVersion: string;
    }
  | {
      kind: 'optional';
      update: AppRelease;
      installedVersion: string;
      dismiss: () => void;
    };

function numericVersionParts(version: string): number[] {
  const parts = version.split('.');
  if (
    parts.length !== 3 ||
    parts.some((part) => !/^\d+$/.test(part))
  ) {
    throw new Error('The app version response was not major.minor.patch.');
  }
  return parts.map(Number);
}

function compareVersions(left: string, right: string): number {
  const leftParts = numericVersionParts(left);
  const rightParts = numericVersionParts(right);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) {
      return leftParts[index] > rightParts[index] ? 1 : -1;
    }
  }
  return 0;
}

function getInstalledVersion(): string {
  return (
    Application.nativeApplicationVersion ??
    Constants.expoConfig?.version ??
    '0.0.0'
  );
}

export function useVersionGate(enabled: boolean): VersionGateState {
  const [state, setState] = useState<VersionGateState>({ kind: 'idle' });
  const dismiss = useCallback(() => {
    setState({ kind: 'open' });
  }, []);

  useEffect(() => {
    if (!enabled) {
      setState({ kind: 'idle' });
      return;
    }

    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    setState({ kind: 'checking' });

    void fetchAppVersion({ signal: controller.signal })
      .then((update) => {
        const installedVersion = getInstalledVersion();
        const belowMinimum =
          compareVersions(installedVersion, update.minSupportedVersion) < 0;
        const belowLatest =
          compareVersions(installedVersion, update.latestVersion) < 0;

        if (belowMinimum || (update.forceUpdate && belowLatest)) {
          setState({
            kind: 'required',
            update,
            installedVersion,
            requiredVersion: belowMinimum
              ? update.minSupportedVersion
              : update.latestVersion,
          });
          return;
        }

        if (!update.forceUpdate && belowLatest) {
          setState({
            kind: 'optional',
            update,
            installedVersion,
            dismiss,
          });
          return;
        }

        setState({ kind: 'open' });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (!controller.signal.aborted) {
          console.warn('[version-gate] Version check failed; allowing app access.', {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          });
        } else {
          console.info('[version-gate] Version check timed out; allowing app access.');
        }
        setState({ kind: 'open' });
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [dismiss, enabled]);

  return state;
}
