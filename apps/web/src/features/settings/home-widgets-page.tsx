import { ArrowDown, ArrowUp } from 'lucide-react';
import { toast } from 'sonner';
import { HOME_WIDGET_LABELS, type HomeWidget } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useHome, useHomeWidgets, useSaveHomeWidgets } from '@/features/home/api';
import { NameForm } from '@/features/home/name-form';
import { errorMessage } from '@/lib/api';

/** Which widgets the Home shows, and in which order. Saved at every change. */
export function HomeWidgetsPage() {
  const widgets = useHomeWidgets();
  const home = useHome();
  const save = useSaveHomeWidgets();
  const apply = (next: HomeWidget[]) =>
    save.mutate(next, { onError: (error) => toast.error(errorMessage(error)) });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Saluto</CardTitle>
          <CardDescription>
            Il nome con cui ti saluta la Home. Lascialo vuoto per un saluto senza nome.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <QueryState query={home} label="il nome">
            {(data) => (
              <NameForm
                key={data.userName ?? ''}
                initial={data.userName ?? ''}
                onSaved={() => toast.success('Nome salvato.')}
              />
            )}
          </QueryState>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Home</CardTitle>
          <CardDescription>
            Scegli cosa vedere nella pagina «Oggi» e in che ordine. Le modifiche si salvano subito.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <QueryState query={widgets} label="i riquadri della Home">
            {(list) => (
              <ul className="divide-y rounded-lg border" aria-label="Riquadri della Home">
                {list.map((widget, index) => {
                  const id = `widget-${widget.id}`;
                  const move = (delta: number) => {
                    const next = [...list];
                    next.splice(index, 1);
                    next.splice(index + delta, 0, widget);
                    apply(next);
                  };
                  return (
                    <li key={widget.id} className="flex items-center gap-3 px-3 py-2">
                      <Checkbox
                        id={id}
                        checked={widget.visible}
                        disabled={save.isPending}
                        onCheckedChange={(checked) =>
                          apply(
                            list.map((item) =>
                              item.id === widget.id ? { ...item, visible: checked === true } : item,
                            ),
                          )
                        }
                      />
                      <Label htmlFor={id} className="flex-1 font-normal">
                        {HOME_WIDGET_LABELS[widget.id]}
                      </Label>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Sposta su «${HOME_WIDGET_LABELS[widget.id]}»`}
                        disabled={index === 0 || save.isPending}
                        onClick={() => move(-1)}
                      >
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Sposta giù «${HOME_WIDGET_LABELS[widget.id]}»`}
                        disabled={index === list.length - 1 || save.isPending}
                        onClick={() => move(1)}
                      >
                        <ArrowDown aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </QueryState>
        </CardContent>
      </Card>
    </div>
  );
}
