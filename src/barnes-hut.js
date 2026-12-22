// Bodies per leaf; below this, summing directly is cheaper than another level.
const LEAF_SIZE = 8;

// Halving this often reaches the limit of double precision, so what is left coincides.
const MAX_HALVINGS = 60;

/**
 * BarnesHutTree - Quadtree gravity in O(N log N).
 * A cell that looks smaller than the opening angle (width / distance) acts on a body as
 * one mass at its center of mass. Nodes are stored in preorder with a skip link, so a
 * walk needs no recursion.
 */
export class BarnesHutTree {
  /**
   * @param {number} openingAngle - Between 0 (exact) and 0.7. Larger values could let a
   *   cell act on a body inside it.
   */
  constructor(openingAngle) {
    if (!(openingAngle >= 0 && openingAngle <= 0.7)) throw new RangeError('openingAngle must be between 0 and 0.7');
    this.openingAngleSq = openingAngle * openingAngle;
    this.allocate(0);
  }

  allocate(capacity) {
    this.capacity = capacity;
    for (const key of ['x', 'y', 'vx', 'vy', 'mass', 'ax', 'ay']) this[key] = new Float64Array(capacity);
    this.order = new Int32Array(capacity);
    // Every inner node has at least two children, so there are fewer than 2N nodes.
    const nodes = 2 * capacity;
    for (const key of ['nodeX', 'nodeY', 'nodeVx', 'nodeVy', 'nodeMass', 'nodeWidthSq']) this[key] = new Float64Array(nodes);
    for (const key of ['nodeStart', 'nodeEnd', 'nodeSkip', 'nodeIsLeaf']) this[key] = new Int32Array(nodes);
  }

  /** Copies the bodies into flat arrays and builds the tree. Expects finite values. */
  build(bodies) {
    const n = bodies.length;
    if (n > this.capacity) this.allocate(n);
    this.count = n;
    this.nodeCount = 0;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const { position, velocity, mass } = bodies[i];
      this.x[i] = position.x;
      this.y[i] = position.y;
      this.vx[i] = velocity.x;
      this.vy[i] = velocity.y;
      this.mass[i] = mass;
      this.order[i] = i;
      minX = Math.min(minX, position.x);
      minY = Math.min(minY, position.y);
      maxX = Math.max(maxX, position.x);
      maxY = Math.max(maxY, position.y);
    }
    if (n > 0) this.addNode(0, n, minX, minY, Math.max(maxX - minX, maxY - minY));
  }

  /** Adds the node for order[start..end), whose bodies lie in the given square, and its children. */
  addNode(start, end, left, top, width) {
    const node = this.nodeCount++;
    let isLeaf = end - start <= LEAF_SIZE;
    let midX = 0;
    let midY = 0;
    let splits = null;

    for (let halvings = 0; !isLeaf; halvings++) {
      const half = width / 2;
      midX = left + half;
      midY = top + half;
      const south = this.partition(start, end, this.y, midY);
      splits = [start, this.partition(start, south, this.x, midX), south, this.partition(south, end, this.x, midX), end];
      const only = [0, 1, 2, 3].find((q) => splits[q + 1] - splits[q] === end - start);
      if (only === undefined) break;

      // All bodies share one quadrant: shrink this cell instead of adding a level.
      if (only % 2 === 1) left = midX;
      if (only >= 2) top = midY;
      width = half;
      isLeaf = halvings === MAX_HALVINGS;
    }

    this.nodeStart[node] = start;
    this.nodeEnd[node] = end;
    this.nodeIsLeaf[node] = isLeaf ? 1 : 0;
    this.nodeWidthSq[node] = width * width;
    this.summarize(node, start, end);

    if (!isLeaf) {
      for (let q = 0; q < 4; q++) {
        if (splits[q] === splits[q + 1]) continue;
        this.addNode(splits[q], splits[q + 1], q % 2 === 1 ? midX : left, q >= 2 ? midY : top, width / 2);
      }
    }
    this.nodeSkip[node] = this.nodeCount;
  }

  /** Moves the bodies with values below pivot to the front and returns where the rest begins. */
  partition(start, end, values, pivot) {
    const { order } = this;
    let boundary = start;
    for (let k = start; k < end; k++) {
      const body = order[k];
      if (values[body] < pivot) {
        order[k] = order[boundary];
        order[boundary++] = body;
      }
    }
    return boundary;
  }

  /** Stores total mass, center of mass and its velocity. */
  summarize(node, start, end) {
    let mass = 0;
    let x = 0;
    let y = 0;
    let vx = 0;
    let vy = 0;
    for (let k = start; k < end; k++) {
      const body = this.order[k];
      const m = this.mass[body];
      mass += m;
      x += m * this.x[body];
      y += m * this.y[body];
      vx += m * this.vx[body];
      vy += m * this.vy[body];
    }
    this.nodeMass[node] = mass;
    if (mass > 0) {
      this.nodeX[node] = x / mass;
      this.nodeY[node] = y / mass;
      this.nodeVx[node] = vx / mass;
      this.nodeVy[node] = vy / mass;
    }
  }

  /**
   * Computes the acceleration of every body into ax and ay.
   * @returns {number} Square of the shortest encounter timescale, treating distant cells as single bodies
   */
  computeAccelerations(G, softeningSq) {
    const { x, y, vx, vy, mass, order, nodeMass, nodeX, nodeY, nodeWidthSq, nodeIsLeaf, nodeSkip } = this;
    let shortestSq = Infinity;
    let ax = 0;
    let ay = 0;

    const pull = (i, dx, dy, relVx, relVy, sourceMass) => {
      const r2 = dx * dx + dy * dy + softeningSq;
      if (r2 < 1e-8) return;
      const factor = G / (r2 * Math.sqrt(r2));
      ax += dx * sourceMass * factor;
      ay += dy * sourceMass * factor;
      const flybySq = r2 / (relVx * relVx + relVy * relVy);
      const freeFallSq = 1 / ((mass[i] + sourceMass) * factor);
      if (flybySq < shortestSq) shortestSq = flybySq;
      if (freeFallSq > 0 && freeFallSq < shortestSq) shortestSq = freeFallSq;
    };

    for (let i = 0; i < this.count; i++) {
      ax = 0;
      ay = 0;
      let node = 0;
      while (node < this.nodeCount) {
        if (nodeMass[node] === 0) {
          node = nodeSkip[node];
          continue;
        }
        const dx = nodeX[node] - x[i];
        const dy = nodeY[node] - y[i];
        if (nodeWidthSq[node] < this.openingAngleSq * (dx * dx + dy * dy)) {
          pull(i, dx, dy, this.nodeVx[node] - vx[i], this.nodeVy[node] - vy[i], nodeMass[node]);
          node = nodeSkip[node];
        } else if (nodeIsLeaf[node]) {
          for (let k = this.nodeStart[node]; k < this.nodeEnd[node]; k++) {
            const j = order[k];
            if (j !== i) pull(i, x[j] - x[i], y[j] - y[i], vx[j] - vx[i], vy[j] - vy[i], mass[j]);
          }
          node = nodeSkip[node];
        } else {
          node++;
        }
      }
      this.ax[i] = ax;
      this.ay[i] = ay;
    }
    return shortestSq;
  }
}
