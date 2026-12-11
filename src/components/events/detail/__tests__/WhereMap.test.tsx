import React from 'react';
import { render } from '@testing-library/react-native';
import WhereMap from '../WhereMap';

describe('WhereMap', () => {
  it('physical: shows the venue name + area and a Directions button', () => {
    const { getByText, getByLabelText } = render(
      <WhereMap venueName="Studio 5" address="MG Road" city="Pune" onDirections={() => {}} />,
    );
    expect(getByText('Studio 5')).toBeTruthy();
    expect(getByText('MG Road, Pune')).toBeTruthy();
    expect(getByLabelText('Directions')).toBeTruthy();
  });

  it('hidden: leaks no venue name, no exact address and no Directions (privacy invariant)', () => {
    const { queryByText, queryByLabelText, getByText } = render(
      <WhereMap venueName="Studio 5" address="MG Road 42" city="Pune" hideAddress onDirections={() => {}} />,
    );
    // Before approval the exact venue + address must NOT render, and there is no deep-link.
    expect(queryByText('Studio 5')).toBeNull();
    expect(queryByText(/MG Road/)).toBeNull();
    expect(queryByLabelText('Directions')).toBeNull();
    // Only the approximate city + the lock tag are shown.
    expect(getByText('Pune')).toBeTruthy();
    expect(getByText('Approx. area')).toBeTruthy();
  });

  it('edit mode: exposes the edit-location pencil', () => {
    const { getByLabelText } = render(<WhereMap venueName="Studio 5" city="Pune" onEdit={() => {}} />);
    expect(getByLabelText('Edit location')).toBeTruthy();
  });
});
