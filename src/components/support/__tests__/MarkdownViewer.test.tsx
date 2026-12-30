/** Support-article markdown: tapping a link has to open that link's own URL. */
import React from 'react';
import { Linking } from 'react-native';
import { render, fireEvent, screen } from '@testing-library/react-native';
import MarkdownViewer from '../MarkdownViewer';

describe('MarkdownViewer links', () => {
    let openURL: jest.SpyInstance;

    beforeEach(() => {
        openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    });

    afterEach(() => {
        openURL.mockRestore();
    });

    // Two links on one line: a URL shared between them would be caught too.
    it('opens the tapped link, including when a line has more than one', () => {
        render(
            <MarkdownViewer content="Read the [guide](https://example.com/guide) or [email us](mailto:help@example.com)." />,
        );

        fireEvent.press(screen.getByText('guide'));
        expect(openURL).toHaveBeenLastCalledWith('https://example.com/guide');

        fireEvent.press(screen.getByText('email us'));
        expect(openURL).toHaveBeenLastCalledWith('mailto:help@example.com');
        expect(openURL).toHaveBeenCalledTimes(2);
    });
});
