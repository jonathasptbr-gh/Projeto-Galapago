export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul3 = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const len3 = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const normalized3 = (a: Vec3): Vec3 => {
  const l = len3(a);
  return l < 1e-9 ? { x: 0, y: 0, z: 0 } : { x: a.x / l, y: a.y / l, z: a.z / l };
};

export class Basis {
  constructor(
    readonly x: Vec3,
    readonly y: Vec3,
    readonly z: Vec3
  ) {}

  static fromEulerYXZ(pitch: number, yaw: number): Basis {
    const cx = Math.cos(pitch);
    const sx = Math.sin(pitch);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    return new Basis(
      { x: cy, y: 0, z: -sy },
      { x: sy * sx, y: cx, z: cy * sx },
      { x: sy * cx, y: -sx, z: cy * cx }
    );
  }

  dot(v: Vec3): Vec3 {
    return { x: dot3(v, this.x), y: dot3(v, this.y), z: dot3(v, this.z) };
  }

  almost(other: Basis, eps = 1e-6): boolean {
    return (
      Math.abs(this.x.x - other.x.x) < eps &&
      Math.abs(this.x.y - other.x.y) < eps &&
      Math.abs(this.x.z - other.x.z) < eps &&
      Math.abs(this.y.x - other.y.x) < eps &&
      Math.abs(this.y.y - other.y.y) < eps &&
      Math.abs(this.y.z - other.y.z) < eps &&
      Math.abs(this.z.x - other.z.x) < eps &&
      Math.abs(this.z.y - other.z.y) < eps &&
      Math.abs(this.z.z - other.z.z) < eps
    );
  }
}

export interface Transform3D {
  basis: Basis;
  origin: Vec3;
}

export class Transform2D {
  constructor(
    readonly bx: Vec2,
    readonly by: Vec2,
    readonly origin: Vec2
  ) {}

  apply(p: Vec2): Vec2 {
    return {
      x: this.bx.x * p.x + this.by.x * p.y + this.origin.x,
      y: this.bx.y * p.x + this.by.y * p.y + this.origin.y,
    };
  }

  vector(p: Vec2): Vec2 {
    return {
      x: this.bx.x * p.x + this.by.x * p.y,
      y: this.bx.y * p.x + this.by.y * p.y,
    };
  }

  inverse(): Transform2D {
    const det = this.bx.x * this.by.y - this.by.x * this.bx.y;
    const ix = { x: this.by.y / det, y: -this.bx.y / det };
    const iy = { x: -this.by.x / det, y: this.bx.x / det };
    return new Transform2D(ix, iy, {
      x: -(ix.x * this.origin.x + iy.x * this.origin.y),
      y: -(ix.y * this.origin.x + iy.y * this.origin.y),
    });
  }
}
