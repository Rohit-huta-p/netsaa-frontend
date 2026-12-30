import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { Modal, View, Text, Pressable, Platform, Alert, type AlertButton } from 'react-native';

/**
 * App-wide confirm dialog, and a working `Alert.alert` for the web.
 *
 * WHY: react-native-web's `Alert` is a no-op (`Alert.alert` does literally nothing on
 * web), so error messages never appeared on netsaa.com and anything behind an alert
 * button silently stalled. On WEB the provider replaces `Alert.alert` with a branded
 * <Modal>, so every existing call works unchanged. On NATIVE it stays the OS Alert,
 * which presents reliably over any open modal; a second RN <Modal> from the app root
 * can fail to appear over a host <Modal> on iOS. See memory `netsa-rnw-alert-gotcha`.
 *
 * Usage (component OR hook):
 *   const confirm = useConfirm();
 *   if (await confirm({ title: 'Delete?', body: '…', confirmLabel: 'Delete', destructive: true })) {
 *     doTheThing();
 *   }
 */
export interface ConfirmOptions {
  title: string;
  body?: string;
  /** Confirm-button label. Default "Confirm". */
  confirmLabel?: string;
  /** Cancel-button label. Default "Cancel". */
  cancelLabel?: string;
  /** Red confirm button for genuinely destructive actions (delete/remove/block). */
  destructive?: boolean;
  /** Acknowledge/message mode: one OK button, no Cancel; the promise always
   *  resolves true. */
  alert?: boolean;
}

export type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

// Dark A·Minimal palette (matches WithdrawConfirm / LeaveWaitlistConfirm).
const BG = '#09090b';
const SURFACE = 'rgba(255,255,255,0.04)';
const HAIRLINE = 'rgba(255,255,255,0.1)';
const TEXT_0 = '#f4f4f5';
const TEXT_2 = '#71717a';
const ORANGE = '#FF6B35';
const ORANGE_INK = '#1A0D06';
const RED = '#EF4444';

/** Ask through Alert.alert: the OS dialog on native, the <Modal> below on web. */
const confirm: ConfirmFn = (opts) =>
  new Promise<boolean>((resolve) => {
    Alert.alert(
      opts.title,
      opts.body,
      opts.alert
        ? [{ text: opts.confirmLabel ?? 'OK', onPress: () => resolve(true) }]
        : [
            { text: opts.cancelLabel ?? 'Cancel', style: 'cancel', onPress: () => resolve(false) },
            { text: opts.confirmLabel ?? 'Confirm', style: opts.destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
          ],
    );
  });

/**
 * Used when no <ConfirmProvider> is mounted (e.g. an isolated unit test). There web has
 * no working Alert, so it falls back to the browser's own dialogs.
 */
const fallbackConfirm: ConfirmFn = async (opts) => {
  if (Platform.OS !== 'web') return confirm(opts);
  const msg = [opts.title, opts.body].filter(Boolean).join('\n\n');
  if (opts.alert) {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') window.alert(msg);
    return true;
  }
  return typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(msg) : true;
};

interface WebAlert {
  id: number;
  title: string;
  body: string;
  buttons: AlertButton[];
}

/** API messages reach alerts unchecked, and rendering an object would crash the whole app. */
const asText = (value: unknown) => (value == null ? '' : String(value));

const BUTTON = {
  cancel: { bg: SURFACE, ink: TEXT_0 },
  destructive: { bg: RED, ink: '#fff' },
  default: { bg: ORANGE, ink: ORANGE_INK },
};

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  // Web only. Alerts wait their turn, so one that lands while another is open is not lost.
  const [queue, setQueue] = useState<WebAlert[]>([]);
  const lastId = useRef(0);

  // Layout effect: in place before any screen's own effects can raise an alert.
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const original = Alert.alert;
    Alert.alert = (title, message, buttons) => {
      const alert: WebAlert = {
        id: ++lastId.current,
        title: asText(title),
        body: asText(message),
        buttons: buttons?.length ? buttons : [{ text: 'OK' }],
      };
      setQueue((q) => [...q, alert]);
    };
    return () => {
      Alert.alert = original;
    };
  }, []);

  const current: WebAlert | undefined = queue[0];

  const close = (button: AlertButton) => {
    setQueue((q) => q.filter((a) => a !== current));
    button.onPress?.();
  };

  // Escape. A lone button still runs, because the next step may hang on it.
  const dismiss = () => {
    const button = current.buttons.length === 1 ? current.buttons[0] : current.buttons.find((b) => b.style === 'cancel');
    if (button) close(button);
  };

  const stacked = !!current && current.buttons.length > 2;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {/* Rendered CONDITIONALLY and keyed per alert — not `<Modal visible={!!current}>` —
          so react-native-web mounts the Modal's <body> portal FRESH each time, appended
          AFTER any host Modal's portal (e.g. ProfileEditModal, MediaViewer). Every RNW
          Modal shares the same zIndex (9999), so stacking is decided by portal DOM order;
          a perpetually-mounted dialog would sit BEHIND a host Modal opened later —
          invisible and unclickable. See memory `netsa-rnw-alert-gotcha`. */}
      {current ? (
        <Modal key={current.id} visible animationType="fade" transparent onRequestClose={dismiss}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
            <View style={{ backgroundColor: BG, borderRadius: 16, borderWidth: 1, borderColor: HAIRLINE, padding: 24, width: '100%', maxWidth: 340, gap: 16 }}>
              <Text className="font-serif" style={{ color: TEXT_0, fontSize: 20, lineHeight: 24 }}>{current.title}</Text>
              {current.body ? (
                <Text className="font-outfit" style={{ color: TEXT_2, fontSize: 14.5, lineHeight: 21 }}>{current.body}</Text>
              ) : null}
              <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 10, marginTop: 4 }}>
                {current.buttons.map((button, i) => {
                  const look = BUTTON[button.style ?? 'default'];
                  return (
                    <Pressable
                      key={i}
                      onPress={() => close(button)}
                      accessibilityRole="button"
                      style={{ flex: stacked ? undefined : 1, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: look.bg, borderWidth: button.style === 'cancel' ? 1 : 0, borderColor: HAIRLINE }}
                    >
                      <Text className="font-outfit" style={{ color: look.ink, fontWeight: button.style === 'cancel' ? '600' : '700', fontSize: 14 }}>{button.text ?? 'OK'}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext) ?? fallbackConfirm;
}
