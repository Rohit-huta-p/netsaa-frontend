import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import ComposerShellV4 from '../ComposerShellV4';
import { useComposerStoreV4 } from '../useComposerStoreV4';

// Stub the step bodies — this is a header/shell wiring test. It also keeps the
// shell's transitive native deps (date picker, media cropper) out of jest.
jest.mock('../steps/Step1Event', () => ({ __esModule: true, default: () => null }));
jest.mock('../steps/Step2WhereWhen', () => ({ __esModule: true, default: () => null }));
jest.mock('../steps/Step3Spots', () => ({ __esModule: true, default: () => null }));
jest.mock('../steps/Step4Register', () => ({ __esModule: true, default: () => null }));
jest.mock('../steps/Step5Describe', () => ({ __esModule: true, default: () => null }));
jest.mock('../steps/StepFeaturing', () => ({ __esModule: true, default: () => null }));
jest.mock('../steps/Step6Publish', () => ({ __esModule: true, default: () => null }));

// The store is a module singleton — start each test on a fresh step 1.
beforeEach(() => { useComposerStoreV4.getState().reset('workshop'); });

describe('ComposerShellV4 — tab-bar header wiring', () => {
  it('renders the serif step title in the body, and no back chip in the header', () => {
    const { getByText, queryByLabelText } = render(
      <ComposerShellV4 onPublish={jest.fn()} onClose={jest.fn()} />,
    );
    // The editorial title now leads the body (relocated out of the header).
    expect(getByText('What are you putting on?')).toBeTruthy();
    // The old header's back chip is gone (Back moved to the footer).
    expect(queryByLabelText('Back a step')).toBeNull();
    expect(queryByLabelText('Close')).toBeNull();
  });

  it('free-jumps to any step from the tab bar (store updates, new lead shows)', () => {
    const { getByLabelText, getByText } = render(
      <ComposerShellV4 onPublish={jest.fn()} onClose={jest.fn()} />,
    );
    fireEvent.press(getByLabelText('Go to step 3: Tickets'));
    expect(useComposerStoreV4.getState().step).toBe(3);
    expect(getByText('Who can come, and the price?')).toBeTruthy();
  });

  it('calls the leave path (onClose) from the Dashboard button', () => {
    const onClose = jest.fn();
    const { getByLabelText } = render(
      <ComposerShellV4 onPublish={jest.fn()} onClose={onClose} />,
    );
    fireEvent.press(getByLabelText('Leave — go to dashboard'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
