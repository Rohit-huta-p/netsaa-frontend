import React from 'react';
import { Animated } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import ComposerTabHeader from '../ComposerTabHeader';

// Mirrors ComposerShellV4's module-local labels (not exported).
const TITLES = ['Event', 'Where', 'Tickets', 'Register', 'Describe', 'Featuring', 'Review'];

const setup = (page: number, over: Partial<React.ComponentProps<typeof ComposerTabHeader>> = {}) => {
  const onJump = jest.fn();
  const onExit = jest.fn();
  const utils = render(
    <ComposerTabHeader
      page={page}
      totalPages={7}
      titles={TITLES}
      shortLabels={TITLES}
      progressAnim={new Animated.Value(page / 7)}
      onJump={onJump}
      onExit={onExit}
      {...over}
    />,
  );
  return { onJump, onExit, ...utils };
};

describe('ComposerTabHeader', () => {
  it('renders the Dashboard button and all seven step tabs', () => {
    const { getByText, getByLabelText } = setup(1);
    expect(getByText('Dashboard')).toBeTruthy();
    expect(getByLabelText('Go to step 1: Event')).toBeTruthy();
    expect(getByLabelText('Go to step 7: Review')).toBeTruthy();
    expect(getByText('Tickets')).toBeTruthy();
  });

  it.each([
    [1, '14 percent complete', '6 left'],
    [4, '57 percent complete', '3 left'],
    [7, '100 percent complete', '0 left'],
  ])('shows rounded %% + steps-left for page %i', (page, pctLabel, leftText) => {
    const { getByLabelText, getByText } = setup(page as number);
    expect(getByLabelText(pctLabel as string)).toBeTruthy();
    expect(getByText(leftText as string)).toBeTruthy();
  });

  it('jumps to a step when its tab is tapped (no validation)', () => {
    const { getByLabelText, onJump } = setup(1);
    fireEvent.press(getByLabelText('Go to step 5: Describe'));
    expect(onJump).toHaveBeenCalledWith(5);
  });

  it('asks to leave (not navigate) when Dashboard is tapped', () => {
    const { getByLabelText, onExit } = setup(2);
    fireEvent.press(getByLabelText('Leave — go to dashboard'));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
