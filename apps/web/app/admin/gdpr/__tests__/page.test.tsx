import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import GdprPage from '../page';
import { apiClient } from '../../../../lib/apiClient';

jest.mock('../../../../lib/apiClient', () => ({
  apiClient: {
    getGDPRReport: jest.fn(),
    getRetentionExports: jest.fn(),
  },
}));

const mocked = apiClient as jest.Mocked<typeof apiClient>;

describe('Admin RGPD — chargement', () => {
  beforeEach(() => jest.clearAllMocks());

  it("affiche une erreur actionnable si l'API ne répond pas", async () => {
    mocked.getGDPRReport.mockRejectedValue(new Error('Données temporairement indisponibles'));
    mocked.getRetentionExports.mockResolvedValue({ exports: [] } as never);

    render(<GdprPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger la rétention RGPD.');
    expect(screen.getByText('Données temporairement indisponibles')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
    await waitFor(() => expect(mocked.getGDPRReport).toHaveBeenCalledTimes(2));
  });
});
