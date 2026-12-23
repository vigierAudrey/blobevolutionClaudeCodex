import { render, screen } from '@testing-library/react';
import MentionsLegalesPage from '../mentions-legales/page';
import ConfidentialitePage from '../confidentialite/page';

jest.mock('@/components/BackBar', () => ({ BackBar: () => null }));

describe('Pages légales', () => {
  it('mentions légales : éditeur, publication, hébergeur et contact', () => {
    render(<MentionsLegalesPage />);
    expect(screen.getByRole('heading', { name: /éditeur du site/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /responsable de la publication/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /hébergeur/i })).toBeInTheDocument();
    expect(screen.getByText(/Hetzner Online GmbH/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^contact$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /politique de confidentialité/i })).toHaveAttribute(
      'href',
      '/confidentialite',
    );
  });

  it('politique de confidentialité : sections obligatoires', () => {
    render(<ConfidentialitePage />);
    for (const name of [
      /qui est responsable/i,
      /les données que nous utilisons/i,
      /pourquoi, et sur quelle base/i,
      /nos prestataires/i,
      /combien de temps/i,
      /cookies/i,
      /tes droits/i,
    ]) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: /cnil/i })).toHaveAttribute('href', 'https://www.cnil.fr/fr/plaintes');
    for (const link of screen.getAllByRole('link', { name: /mentions légales/i })) {
      expect(link).toHaveAttribute('href', '/mentions-legales');
    }
  });

  it('politique de confidentialité : sous-traitants réellement utilisés', () => {
    render(<ConfidentialitePage />);
    for (const provider of ['Hetzner Online', 'Brevo', 'Cloudflare', 'Google Firebase', 'OpenStreetMap']) {
      expect(screen.getAllByText(new RegExp(provider)).length).toBeGreaterThan(0);
    }
  });

  it("les points à compléter restent visibles (pas d'information inventée)", () => {
    const { container } = render(<ConfidentialitePage />);
    expect(container.textContent).toMatch(/\[À COMPLÉTER/);
  });
});
