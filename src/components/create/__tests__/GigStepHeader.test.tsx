import React from 'react';
import { Animated } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import GigStepHeader from '../GigStepHeader';

// Mirrors GigFormV2's module-local constants (not exported).
const TITLES = ['The gig', 'When & where', 'Who fits', 'Compensation', 'Describe & terms', 'Review & publish'];
const SHORT = ['Gig', 'Where', 'Fit', 'Pay', 'Describe', 'Publish'];

const setup = (page: number, over: Partial<React.ComponentProps<typeof GigStepHeader>> = {}) => {
  const onJump = jest.fn();
  const onExit = jest.fn();
  const utils = render(
    <GigStepHeader
      page={page}
      totalPages={6}
      titles={TITLES}
      shortLabels={SHORT}
      progressAnim={new Animated.Value(page / 6)}
      onJump={onJump}
      onExit={onExit}
      {...over}
    />,
  );
  return { onJump, onExit, ...utils };
};

describe('GigStepHeader', () => {
  it('renders the Dashboard button and all six step tabs', () => {
    const { getByText, getByLabelText } = setup(1);
    expect(getByText('Dashboard')).toBeTruthy();
    expect(getByLabelText('Go to step 1: Gig')).toBeTruthy();
    expect(getByLabelText('Go to step 6: Publish')).toBeTruthy();
    expect(getByText('The gig')).toBeTruthy();
    expect(getByText('Review & publish')).toBeTruthy();
  });

  it.each([
    [1, '17 percent complete', '5 left'],
    [3, '50 percent complete', '3 left'],
    [6, '100 percent complete', '0 left'],
  ])('shows rounded %% + steps-left for page %i', (page, pctLabel, leftText) => {
    const { getByLabelText, getByText } = setup(page as number);
    expect(getByLabelText(pctLabel as string)).toBeTruthy();
    expect(getByText(leftText as string)).toBeTruthy();
  });

  it('jumps to a step when its tab is tapped', () => {
    const { getByLabelText, onJump } = setup(1);
    fireEvent.press(getByLabelText('Go to step 4: Pay'));
    expect(onJump).toHaveBeenCalledWith(4);
  });

  it('asks to leave (not navigate) when Dashboard is tapped', () => {
    const { getByLabelText, onExit } = setup(2);
    fireEvent.press(getByLabelText('Leave — go to dashboard'));
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
