import type { Cell, Point, SpatialIndex } from '@frd/domain';
import { gridDisk, latLngToCell } from 'h3-js';

/** Drop-in replacement for the fixed district when a region grows past one. Not used by the MVP flow. */
export class H3Index implements SpatialIndex {
  readonly resolution: number;
  constructor(resolution = 8) { this.resolution = resolution; }
  cellFor(p: Point): Cell { return { scheme: 'h3', cell: latLngToCell(p.lat, p.lng, this.resolution), resolution: this.resolution }; }
  neighbours(c: Cell, rings: number): Cell[] { return gridDisk(c.cell, rings).map((cell) => ({ ...c, cell })); }
}
