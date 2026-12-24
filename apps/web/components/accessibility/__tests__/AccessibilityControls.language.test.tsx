import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import { AccessibilityProvider } from '../AccessibilityProvider';
import { AccessibilityControls } from '../AccessibilityControls';

const mockPathname = jest.fn<string, []>();
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname() }));
jest.mock('@/components/theme/ThemeToggle', () => ({ ThemeToggle: () => null }));

function renderControls() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
      <AccessibilityProvider>
        <AccessibilityControls />
      </AccessibilityProvider>
    </NextIntlClientProvider>,
  );
}

describe('AccessibilityControls — choix de langue', () => {
  it('propose la langue sur une page traduite', () => {
    mockPathname.mockReturnValue('/login');
    renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Réglages langue, thème et accessibilité' }));
    expect(document.querySelector('[data-language-selector]')).not.toBeNull();
  });

  it('masque la langue sur une page non traduite', () => {
    mockPathname.mockReturnValue('/dashboard');
    renderControls();
    fireEvent.click(screen.getByRole('button', { name: 'Réglages thème et accessibilité' }));
    expect(document.querySelector('[data-language-selector]')).toBeNull();
  });
});
