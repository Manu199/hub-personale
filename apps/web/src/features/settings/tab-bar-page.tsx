import { ArrowDown, ArrowUp } from 'lucide-react';
import { NAV_ITEMS, type NavItem } from '@/app/nav-items';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { CHOSEN_TABS_MAX, setChosenTabs, useTabOrder } from '@/lib/tabs';

/** Which sections the phone's bottom bar shows between «Oggi» and «Altro», and in which order. */
export function TabBarPage() {
  const chosen = useTabOrder().slice(1);
  const full = chosen.length >= CHOSEN_TABS_MAX;
  const selected = chosen.flatMap((to) => NAV_ITEMS.find((item) => item.to === to) ?? []);
  const others = NAV_ITEMS.filter((item) => item.to !== '/' && !chosen.includes(item.to));

  const move = (index: number, delta: number) => {
    const next = [...chosen];
    const [item] = next.splice(index, 1);
    if (item === undefined) return;
    next.splice(index + delta, 0, item);
    setChosenTabs(next);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Barra in basso</CardTitle>
        <CardDescription>
          Sul telefono la barra ha al massimo 5 pulsanti: «Oggi» e «Altro» ci sono sempre, gli altri{' '}
          {CHOSEN_TABS_MAX} li scegli tu. Le sezioni fuori dalla barra restano in «Altro». La scelta
          vale per questo dispositivo.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Nella barra</h3>
          {selected.length === 0 ? (
            <p className="text-sm text-muted-foreground">Solo «Oggi» e «Altro».</p>
          ) : (
            <ul className="divide-y rounded-lg border" aria-label="Nella barra">
              {selected.map((item, index) => (
                <Row
                  key={item.to}
                  item={item}
                  checked
                  onChange={() => setChosenTabs(chosen.filter((to) => to !== item.to))}
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Sposta prima «${item.label}»`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Sposta dopo «${item.label}»`}
                    disabled={index === selected.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                </Row>
              ))}
            </ul>
          )}
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">In «Altro»</h3>
          {full && (
            <p className="text-sm text-muted-foreground">
              La barra è piena: togli una sezione per metterne un&apos;altra.
            </p>
          )}
          <ul className="divide-y rounded-lg border" aria-label="In «Altro»">
            {others.map((item) => (
              <Row
                key={item.to}
                item={item}
                checked={false}
                disabled={full}
                onChange={() => setChosenTabs([...chosen, item.to])}
              />
            ))}
          </ul>
        </section>
      </CardContent>
    </Card>
  );
}

function Row({
  item,
  checked,
  disabled = false,
  onChange,
  children,
}: {
  item: NavItem;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  children?: React.ReactNode;
}) {
  const id = `tab-${item.to.slice(1)}`;
  const Icon = item.icon;
  return (
    <li className="flex min-h-13 items-center gap-3 px-3 py-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
      <Label htmlFor={id} className="flex flex-1 items-center gap-2 font-normal">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        {item.label}
      </Label>
      {children}
    </li>
  );
}
