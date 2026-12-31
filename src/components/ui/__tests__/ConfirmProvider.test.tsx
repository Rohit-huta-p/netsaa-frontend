// react-native-web ships an empty Alert.alert, so on the web every message and every
// "OK → next step" silently did nothing. The provider gives web a working one.

import React from 'react';
import { Alert, Modal, Platform, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ConfirmProvider, useConfirm, type ConfirmFn } from '../ConfirmProvider';

let confirm: ConfirmFn;
const Host = () => {
  confirm = useConfirm();
  return <Text>app</Text>;
};
const mount = () => render(<ConfirmProvider><Host /></ConfirmProvider>);
const alertWith = (...args: Parameters<typeof Alert.alert>) => act(() => Alert.alert(...args));
/** Escape on the web, back on Android. */
const dismiss = (ui: ReturnType<typeof mount>) => act(() => ui.UNSAFE_getByType(Modal).props.onRequestClose());

const original = Alert.alert;
const inert = jest.fn();
beforeEach(() => {
  inert.mockClear();
  Alert.alert = inert;
});
afterEach(() => {
  Alert.alert = original;
  jest.restoreAllMocks();
});

describe('on the web', () => {
  beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'web'); });

  it('shows a message-only alert until OK is pressed', () => {
    const ui = mount();
    alertWith('Error', 'Applications are paused for this gig');
    expect(ui.getByText('Applications are paused for this gig')).toBeTruthy();

    fireEvent.press(ui.getByText('OK'));
    expect(ui.queryByText('Error')).toBeNull();
  });

  it('runs a single button however the alert is closed, so the next step is never lost', () => {
    const ui = mount();
    const signOut = jest.fn();

    alertWith('Account Deleted', 'Your account has been deleted.', [{ text: 'OK', onPress: signOut }]);
    fireEvent.press(ui.getByText('OK'));
    expect(signOut).toHaveBeenCalledTimes(1);

    alertWith('Account Deleted', 'Your account has been deleted.', [{ text: 'OK', onPress: signOut }]);
    dismiss(ui);
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it('treats closing a two-button alert as cancel', () => {
    const ui = mount();
    const cancel = jest.fn();
    const remove = jest.fn();
    alertWith('Remove device', undefined, [
      { text: 'Cancel', style: 'cancel', onPress: cancel },
      { text: 'Remove', style: 'destructive', onPress: remove },
    ]);
    dismiss(ui);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it('shows every option of a menu and runs the one picked', () => {
    const ui = mount();
    const pin = jest.fn();
    alertWith('Comment', undefined, [{ text: 'Pin', onPress: pin }, { text: 'Delete', style: 'destructive' }, { text: 'Cancel', style: 'cancel' }]);
    expect(ui.getByText('Delete')).toBeTruthy();
    fireEvent.press(ui.getByText('Pin'));
    expect(pin).toHaveBeenCalledTimes(1);
    expect(ui.queryByText('Comment')).toBeNull();
  });

  it('shows alerts one at a time, and an alert that lands mid-confirm does not lose the answer', async () => {
    const ui = mount();
    let answer!: Promise<boolean>;
    act(() => { answer = confirm({ title: 'Close this gig?', confirmLabel: 'Close gig' }); });
    alertWith('Error', 'Could not refresh');
    expect(ui.queryByText('Could not refresh')).toBeNull();

    fireEvent.press(ui.getByText('Close gig'));
    await expect(answer).resolves.toBe(true);
    expect(ui.getByText('Could not refresh')).toBeTruthy();
  });

  it('resolves an acknowledge-only confirm as true when it is closed', async () => {
    const ui = mount();
    let answer!: Promise<boolean>;
    act(() => { answer = confirm({ title: 'Upload failed', alert: true }); });
    dismiss(ui);
    await expect(answer).resolves.toBe(true);
  });

  it('survives a message that is not text', () => {
    const ui = mount();
    alertWith('Error', { code: 11000 } as any);
    expect(ui.getByText('Error')).toBeTruthy();
  });

  it('puts the original back when it unmounts', () => {
    mount().unmount();
    expect(Alert.alert).toBe(inert);
  });
});

it('leaves the phone alert alone', () => {
  const ui = mount();
  alertWith('Error', 'Try again.');
  expect(inert).toHaveBeenCalledWith('Error', 'Try again.');
  expect(ui.queryByText('Try again.')).toBeNull();
});
