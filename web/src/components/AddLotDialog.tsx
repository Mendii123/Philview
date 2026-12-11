'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { FieldLabel } from './FieldLabel';
import { LOT_STATUS_STYLE } from './LotMapView';
import { isPointInPolygon, pointsToSvg, type LotPoint } from '@/lib/lotGeometry';
import { LOT_PLAN_ESTATE_CROP } from '@/lib/lotPlanGeoref';
import { LOT_ALREADY_ADDED, LOT_STATUSES, createLot, subscribeToLots, type Lot, type LotStatus } from '@/lib/lots';
import { newLotProblem, traceLotCell, type PlanPixels } from '@/lib/lotTrace';
import { useGuardedWrite } from '@/lib/useGuardedWrite';

const PLAN_SRC = '/lot-plan.png';
const NO_HOUSE = 'none';

/** The plan's own pixels, read once per opening. Same origin, so the canvas is not tainted. */
async function loadPlanPixels(): Promise<PlanPixels> {
  const image = new Image();
  image.src = PLAN_SRC;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No canvas');
  context.drawImage(image, 0, 0);
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
}

/**
 * Add a lot to the map by clicking it on the plan: the outline is traced, not drawn (`lotTrace.ts`),
 * and the Accountant reads the lot number and area off the plan. Saved lots show on this plan so a
 * lot is not added twice, and the outline shows before saving because the plan's printed marks can
 * cut into a cell.
 */
export function AddLotDialog({ open, onClose, updatedBy, houses }: {
  open: boolean;
  onClose: () => void;
  updatedBy: string;
  /** Linking a house here turns its map pin into this outline, and its status comes along. */
  houses: ReadonlyArray<{ id: string; name: string; status?: string }>;
}) {
  const [lots, setLots] = useState<Lot[]>([]);
  const [houseId, setHouseId] = useState(NO_HOUSE);
  const [outline, setOutline] = useState<LotPoint[] | null>(null);
  const [block, setBlock] = useState('');
  const [number, setNumber] = useState('');
  const [areaSqm, setAreaSqm] = useState('');
  const [status, setStatus] = useState<LotStatus>('available');
  const [formError, setFormError] = useState<string | null>(null);
  const pixels = useRef<PlanPixels | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const { isBusy, guard } = useGuardedWrite();

  useEffect(() => {
    if (!open) return undefined;
    return subscribeToLots(setLots, () => toast.error('Could not load the lots.'));
  }, [open]);

  const reset = () => {
    setOutline(null);
    setBlock('');
    setNumber('');
    setAreaSqm('');
    setStatus('available');
    setHouseId(NO_HOUSE);
    setFormError(null);
  };

  const chooseHouse = (id: string) => {
    setHouseId(id);
    const house = houses.find((entry) => entry.id === id);
    if (house?.status) setStatus(house.status.toLowerCase() as LotStatus);
  };

  const close = () => {
    reset();
    onClose();
  };

  const pickCell = async (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const click: LotPoint = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
    if (lots.some((lot) => isPointInPolygon(click, lot.shape))) {
      toast.error('That lot is already on the map. Change its status from its panel.');
      return;
    }
    try {
      pixels.current ??= await loadPlanPixels();
    } catch (error) {
      console.error('Could not read the plan image', error);
      toast.error('The plan could not be read. Please try again.');
      return;
    }
    const trace = traceLotCell(pixels.current, click);
    if (!trace.ok) {
      toast.error(trace.reason);
      return;
    }
    setOutline(trace.points);
    setFormError(null);
  };

  const save = () => {
    if (!outline) return;
    const problem = newLotProblem({ block, number, areaSqm });
    setFormError(problem);
    if (problem) return;
    void guard('add-lot', {
      write: async () => {
        await createLot(
          {
            block: Number(block),
            number: number.trim().toUpperCase(),
            areaSqm: Number(areaSqm),
            status,
            propertyId: houseId === NO_HOUSE ? null : houseId,
            shape: { points: outline },
          },
          updatedBy,
        );
        toast.success('Lot added to the map.');
        close();
      },
      errorMessage: (error) =>
        error instanceof Error && error.message === LOT_ALREADY_ADDED ? LOT_ALREADY_ADDED : 'The lot could not be saved. Please try again.',
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Add a lot</DialogTitle>
          <DialogDescription>
            Click the lot on the plan and its outline is found for you. Lots already on the map are coloured.
          </DialogDescription>
        </DialogHeader>

        <div
          ref={(node) => {
            // Opens on the estate, not on the sheet's empty left margin.
            if (node && !scroller.current) node.scrollLeft = LOT_PLAN_ESTATE_CROP.x0 * node.scrollWidth;
            scroller.current = node;
          }}
          className="h-[55vh] overflow-auto border border-border"
        >
          <div role="presentation" className="relative w-[220%] cursor-crosshair" onClick={(event) => void pickCell(event)}>
            <img src={PLAN_SRC} alt="Malolos Heights Estate subdivision plan" className="block w-full" />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
              {lots.map((lot) => {
                const style = LOT_STATUS_STYLE[lot.status];
                return <polygon key={lot.id} points={pointsToSvg(lot.shape)} fill={style.fill} stroke={style.stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />;
              })}
              {outline ? (
                <polygon points={pointsToSvg({ points: outline })} fill="rgba(37,99,235,0.45)" stroke="#1d4ed8" strokeWidth={3} vectorEffect="non-scaling-stroke" />
              ) : null}
            </svg>
          </div>
        </div>

        {outline ? (
          <div className="grid gap-3 sm:grid-cols-5">
            <div className="space-y-1">
              <FieldLabel htmlFor="add-lot-house">House on this lot</FieldLabel>
              <Select value={houseId} onValueChange={chooseHouse}>
                <SelectTrigger id="add-lot-house"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_HOUSE}>None (lot only)</SelectItem>
                  {houses.filter((house) => !lots.some((lot) => lot.propertyId === house.id)).map((house) => (
                    <SelectItem key={house.id} value={house.id}>{house.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="add-lot-block" required>Block</FieldLabel>
              <Input id="add-lot-block" inputMode="numeric" value={block} onChange={(event) => setBlock(event.target.value)} />
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="add-lot-number" required>Lot number</FieldLabel>
              <Input id="add-lot-number" value={number} onChange={(event) => setNumber(event.target.value)} />
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="add-lot-area" required>Area (sqm)</FieldLabel>
              <Input id="add-lot-area" inputMode="decimal" value={areaSqm} onChange={(event) => setAreaSqm(event.target.value)} />
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="add-lot-status">Status</FieldLabel>
              <Select value={status} onValueChange={(value) => setStatus(value as LotStatus)}>
                <SelectTrigger id="add-lot-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LOT_STATUSES.map((value) => (
                    <SelectItem key={value} value={value}>{LOT_STATUS_STYLE[value].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">The lot number and area are printed inside each lot on the plan.</p>
        )}
        {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={isBusy}>Cancel</Button>
          <Button onClick={save} disabled={!outline || isBusy}>{isBusy ? 'Saving…' : 'Save lot'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
