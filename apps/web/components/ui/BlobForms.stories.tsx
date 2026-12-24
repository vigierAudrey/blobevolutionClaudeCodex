import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './button';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from './card';
import { Input } from './input';
import { Textarea } from './textarea';
import { Badge } from './badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { BlobAlert, BlobPageHeader } from '../blob';

const meta: Meta = {
  title: 'UI/Blob Forms',
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

function FormStates({ dark = false }: { dark?: boolean }) {
  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-screen bg-background p-4 text-foreground">
        <div className="mx-auto max-w-2xl space-y-6">
          <BlobPageHeader title="Demande de cours" subtitle="Des champs lisibles, des actions accessibles et des états explicites." />
          <Card>
            <CardHeader><Badge>Rider</Badge><CardTitle>Prépare ta demande</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <label className="block space-y-2"><span>Spot</span><Input placeholder="Hourtin" /></label>
              <label className="block space-y-2"><span>Précisions</span><Textarea placeholder="Tes attentes pour le cours" /></label>
              <Select defaultValue="surf"><SelectTrigger aria-label="Sport"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="surf">Surf</SelectItem><SelectItem value="kite">Kitesurf</SelectItem></SelectContent></Select>
              <Input aria-label="Champ indisponible" disabled placeholder="Indisponible pendant l’enregistrement" />
              <Input aria-label="Champ invalide" aria-invalid="true" aria-describedby="input-error" className="border-destructive" />
              <p id="input-error" className="text-sm text-foreground">Indique un lieu valide.</p>
              <BlobAlert variant="error">Impossible d’enregistrer. Réessaie dans un instant.</BlobAlert>
              <BlobAlert variant="success">Ta demande est en ligne.</BlobAlert>
            </CardContent>
            <CardFooter>
              <Button>Enregistrer</Button><Button variant="outline">Annuler</Button>
              <Button disabled aria-busy="true">Enregistrement…</Button>
              <Button variant="destructive">Supprimer la demande</Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
export const Light: Story = { render: () => <FormStates /> };
export const Dark: Story = { render: () => <FormStates dark /> };
export const Mobile: Story = { render: () => <div style={{ maxWidth: 360 }}><FormStates /></div> };
