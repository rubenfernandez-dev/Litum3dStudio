"use strict";
const LithoGeometry = (() => {
  const tau = Math.PI * 2;
  function roundPoint(u, v, thickness, options, scale = 1, sweep = tau) {
    const angle = (u - 0.5) * sweep;
    const radius = options.width * scale / 2 + thickness;
    return [Math.sin(angle) * radius, (v - 0.5) * options.height, Math.cos(angle) * radius];
  }
  function smoothStep(start, end, v) {
    const t = Math.min(1, Math.max(0, (v - start) / (end - start)));
    return t * t * (3 - 2 * t);
  }

  function vessel(label, icon, variants) {
    const defaultVariant = Object.keys(variants)[0];
    return {
      label, icon, closed: true, field: "base-thickness", floor: true, variants,
      point(u, v, thickness, options) {
        const variant = Object.hasOwn(variants, options.variant) ? options.variant : defaultVariant;
        return roundPoint(u, v, thickness, options, variants[variant].scale(v));
      }
    };
  }

  // Each profile maps the photo coordinates and outward thickness to millimetres.
  const profiles = {
    flat: { label: "Plana", icon: "▱", closed: false,
      point: (u, v, t, o) => [(u - 0.5) * o.width, (v - 0.5) * o.height, t] },
    cylinder: { label: "Cilíndrica", icon: "◉", closed: true, point: roundPoint },
    cone: { label: "Cónica", icon: "△", closed: true, field: "top",
      point: (u, v, t, o) => roundPoint(u, v, t, o, 1 - v * (1 - o.top / 100)) },
    polygon: { label: "Poligonal", icon: "⬡", closed: true, field: "sides",
      surfaceWidth: o => o.sides * o.width * Math.sin(Math.PI / o.sides),
      segments: (count, o) => Math.ceil(count / o.sides) * o.sides,
      point(u, v, t, o) {
        const face = u * o.sides;
        const side = Math.floor(face);
        const fraction = face - side;
        const a = (side / o.sides - 0.5) * tau;
        const b = a + tau / o.sides;
        const radius = o.width / 2 + t / Math.cos(Math.PI / o.sides);
        return [
          radius * (Math.sin(a) * (1 - fraction) + Math.sin(b) * fraction),
          (v - 0.5) * o.height,
          radius * (Math.cos(a) * (1 - fraction) + Math.cos(b) * fraction)
        ];
      } },
    arc: { label: "Arco", icon: "◠", closed: false, field: "arc-angle",
      surfaceWidth: o => Math.PI * o.width * o["arc-angle"] / 360,
      point: (u, v, t, o) => roundPoint(u, v, t, o, 1, tau * o["arc-angle"] / 360) },
    candle: vessel("Portavelas", "⊔", {
      round: { label: "Redondo", scale: v => 1 + 0.1 * v },
      bowl: { label: "Cuenco", scale: v => 1 + 0.36 * Math.sin(Math.PI * v / 2) },
      tulip: { label: "Tulipa", scale: v => 1 - 0.18 * Math.sin(Math.PI * v) ** 2 + 0.3 * v ** 2 },
      barrel: { label: "Barril", scale: v => 1 + 0.31 * Math.sin(Math.PI * v) - 0.04 * v }
    }),
    vase: vessel("Florero", "⚱", {
      classic: { label: "Clásico", scale: v => 1 + 0.28 * Math.sin(Math.PI * v) ** 2 -
        0.36 * smoothStep(0.46, 0.82, v) + 0.18 * smoothStep(0.85, 1, v) },
      bottle: { label: "Botella", scale: v => 1 + 0.14 * smoothStep(0, 0.22, v) -
        0.65 * smoothStep(0.53, 0.78, v) + 0.06 * smoothStep(0.91, 1, v) },
      amphora: { label: "Ánfora", scale: v => 1 + 0.55 * Math.sin(Math.PI * v) ** 2 -
        0.23 * smoothStep(0.54, 0.87, v) + 0.12 * smoothStep(0.91, 1, v) },
      trumpet: { label: "Trompeta", scale: v => 1 - 0.26 * Math.sin(Math.PI * v) ** 2 + 0.45 * v ** 3 }
    })
  };

  function surfaceWidth(options) {
    const profile = profiles[options.shape];
    return profile.surfaceWidth?.(options) ?? options.width * (profile.closed ? Math.PI : 1);
  }

  function borderRamp(width) {
    return Math.min(0.6, width * 0.3);
  }

  function edgeSamples(size, start, end) {
    const samples = [];
    if (start) samples.push(start.width / size, (start.width + borderRamp(start.width)) / size);
    if (end) samples.push(1 - end.width / size, 1 - (end.width + borderRamp(end.width)) / size);
    return samples;
  }

  function edgeThickness(distance, border, base, peak) {
    if (!border) return base;
    const ramp = borderRamp(border.width);
    const amount = Math.max(0, Math.min(1, (border.width + ramp - distance) / ramp));
    return base + (peak + border.rise - base) * amount;
  }

  function refine(samples, marks) {
    for (const mark of marks) {
      samples = samples.filter(value => Math.abs(value - mark) > 1e-7);
      samples.push(mark);
    }
    return samples.sort((a, b) => a - b);
  }

  function build(options, sample, resolution = 180, connection = null) {
    const profile = profiles[options.shape];
    const surface = surfaceWidth(options);
    const ratio = surface / options.height;
    const panels = options.panels || 1;
    const horizontal = Math.max(32, panels * 24, Math.round(resolution * Math.min(1, ratio)));
    const baseColumns = profile.segments ? profile.segments(horizontal, options) : Math.ceil(horizontal / panels) * panels;
    const baseRows = Math.max(24, Math.round(resolution * Math.min(1, 1 / ratio)));
    let positions = connection?.positions ?? Array.from({ length: baseColumns + Number(!profile.closed) }, (_, x) => x / baseColumns);
    let rows = Array.from({ length: baseRows + 1 }, (_, y) => y / baseRows);
    const border = options.border;
    // A shared border also accepts the original width/rise representation.
    const bottom = border?.bottom ?? (border?.width ? border : null);
    const top = border?.top ?? (border?.width ? border : null);
    const sides = profile.closed ? null : border?.sides ?? (border?.width ? border : null);
    if (border) {
      rows = refine(rows, edgeSamples(options.height, bottom, top));
      if (sides) positions = refine(positions, edgeSamples(surface, sides, sides));
    }
    const innerStart = connection?.height ?? (profile.floor ? options["base-thickness"] : 0);
    const innerV = innerStart / options.height;
    if (innerStart) rows = refine(rows, [innerV]);
    const innerRow = rows.indexOf(innerV);
    const columns = positions.length;
    const nx = columns - Number(!profile.closed);
    const ny = rows.length - 1;
    const layer = columns * rows.length;
    const vertices = new Float32Array((layer * 2 + (profile.floor ? 2 : 0)) * 4);
    const triangles = [];
    for (let y = 0; y <= ny; y++) {
      for (let x = 0; x < columns; x++) {
        const u = positions[x], v = rows[y];
        let tone = sample(u, 1 - v, options);
        if (profile.closed && panels === 1) {
          // Blend both photo edges into one shared, continuous relief seam.
          const blend = Math.max(0, 1 - Math.min(u, 1 - u) * 26);
          if (blend) tone += ((sample(0, 1 - v, options) + sample(1, 1 - v, options)) / 2 - tone) * blend;
        }
        let thickness = options.min + (options.max - options.min) * (options.invert ? tone : 1 - tone);
        if (border) {
          thickness = Math.max(
            edgeThickness(v * options.height, bottom, thickness, options.max),
            edgeThickness((1 - v) * options.height, top, thickness, options.max),
            edgeThickness(Math.min(u, 1 - u) * surface, sides, thickness, options.max)
          );
        }
        const index = y * columns + x;
        vertices.set([...profile.point(u, v, thickness, options), thickness], index * 4);
        vertices.set([...profile.point(u, v, 0, options), thickness], (index + layer) * 4);
      }
    }

    function quad(a, b, c, d) {
      triangles.push(a, b, c, a, c, d);
    }
    function rim(a, b) {
      quad(b, a, a + layer, b + layer);
    }
    if (profile.floor) {
      const underside = layer * 2;
      const floorTop = underside + 1;
      vertices.set([0, -options.height / 2, 0, options["base-thickness"]], underside * 4);
      vertices.set([0, -options.height / 2 + innerStart, 0, options["base-thickness"]], floorTop * 4);
      for (let x = 0; x < nx; x++) {
        const next = (x + 1) % columns;
        const inner = layer + innerRow * columns;
        triangles.push(next, x, underside, inner + x, inner + next, floorTop);
      }
    }
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const a = y * columns + x;
        const b = y * columns + (x + 1) % columns;
        const c = b + columns, d = a + columns;
        quad(a, b, c, d);
        if (y >= innerRow) quad(a + layer, d + layer, c + layer, b + layer);
        if (y === 0 && !innerStart) rim(a, b);
        if (y === ny - 1) rim(c, d);
        if (!profile.closed && x === 0) rim(d, a);
        if (!profile.closed && x === nx - 1) rim(b, c);
      }
    }
    const mesh = { vertices, triangles: Uint32Array.from(triangles), options };
    if (connection) {
      mesh.outerRing = Array.from({ length: columns }, (_, index) => index);
      mesh.innerRing = mesh.outerRing.map(index => index + layer + innerRow * columns);
    }
    return mesh;
  }

  function stl({ vertices, triangles, options, bedY = vertices[1] }) {
    const buffer = new ArrayBuffer(84 + triangles.length / 3 * 50);
    const data = new DataView(buffer);
    new Uint8Array(buffer).set(new TextEncoder().encode("LITUM3D Studio | millimeters"));
    data.setUint32(80, triangles.length / 3, true);
    function vertex(index) {
      const offset = index * 4;
      const x = vertices[offset], y = vertices[offset + 1], z = vertices[offset + 2];
      return options.shape === "flat" ? [x, y, z] : [x, -z, y - bedY];
    }
    for (let i = 0; i < triangles.length; i += 3) {
      const a = vertex(triangles[i]), b = vertex(triangles[i + 1]), c = vertex(triangles[i + 2]);
      const u = b.map((value, index) => value - a[index]);
      const v = c.map((value, index) => value - a[index]);
      const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const length = Math.hypot(...normal) || 1;
      const offset = 84 + i / 3 * 50;
      [...normal.map(value => value / length), ...a, ...b, ...c].forEach((value, index) => {
        data.setFloat32(offset + index * 4, value, true);
      });
    }
    return buffer;
  }

  function modularPlan(options, bedX, bedY, bedZ, requested = 0) {
    const border = options.border;
    const radius = options.width / 2;
    const outer = radius + options.max + Math.max(border?.rise ?? 0, border?.top?.rise ?? 0, border?.bottom?.rise ?? 0);
    const span = sectors => {
      const angle = Math.PI / sectors;
      return [2 * outer * Math.sin(angle), outer - radius * Math.cos(angle)];
    };
    const fits = ([x, y]) => (x <= bedX - 6 && y <= bedY - 6) || (x <= bedY - 6 && y <= bedX - 6);
    let sectors = requested || 3;
    while (!requested && sectors < 64 && !fits(span(sectors))) sectors++;
    if (!fits(span(sectors))) throw new Error("Aumenta el número de sectores o revisa el tamaño de la cama.");
    const rows = Math.ceil(options.height / (bedZ - 3));
    if (rows * sectors > 120) throw new Error("El ZIP admite hasta 120 piezas. Amplía el volumen de impresión o reduce las dimensiones.");
    const rowHeight = options.height / rows;
    const [x, y] = span(sectors);
    const clipWidth = Math.min(24, 1.6 * Math.PI * options.width / sectors);
    const clipHeight = Math.min(20, rowHeight);
    if (!fits([clipWidth, 3])) throw new Error("El refuerzo de unión no cabe en la cama indicada.");
    return { sectors, rows, rowHeight, bounds: [x, y, rowHeight], rotated: x > bedX - 6 || y > bedY - 6, clipWidth, clipHeight };
  }

  function modularPiece(options, sample, plan, column, row) {
    const border = options.border;
    const piece = build({
      ...options, shape: "arc", "arc-angle": 360 / plan.sectors, height: plan.rowHeight, panels: 1,
      border: {
        bottom: row === 0 ? border?.bottom ?? (border?.width ? border : null) : null,
        top: row === plan.rows - 1 ? border?.top ?? (border?.width ? border : null) : null
      }
    }, (u, v) => {
      const around = (column + u) / plan.sectors;
      const vertical = (plan.rows - 1 - row + v) / plan.rows;
      if (around === 0 || around === 1) return (sample(0, vertical) + sample(1, vertical)) / 2;
      return sample(around, vertical);
    }, 200);
    if (plan.rotated) {
      for (let index = 0; index < piece.vertices.length; index += 4) {
        const x = piece.vertices[index];
        piece.vertices[index] = -piece.vertices[index + 2];
        piece.vertices[index + 2] = x;
      }
    }
    return piece;
  }

  function modularClip(options, plan, gap) {
    const thickness = 2;
    return build({
      shape: "arc", width: options.width - 2 * (thickness + gap), height: plan.clipHeight,
      "arc-angle": 360 * plan.clipWidth / (Math.PI * options.width), min: thickness, max: thickness
    }, () => 1, 50);
  }

  function modularCoupon(options, plan) {
    return build({
      shape: "arc", width: options.width, height: plan.clipHeight,
      "arc-angle": 180 * plan.clipWidth / (Math.PI * options.width),
      min: options.max, max: options.max
    }, () => 1, 50);
  }

  function puzzlePlan(options, bedX, bedY, bedZ, requested, { limit, tab, gap }) {
    const radius = options.width / 2;
    const border = options.border;
    const outer = radius + options.max + Math.max(border?.rise ?? 0, border?.top?.rise ?? 0, border?.bottom?.rise ?? 0);
    let best;
    for (let sectors = requested || 3; sectors <= (requested || 64); sectors++) {
      const arc = Math.PI * options.width / sectors;
      if (arc < tab + 4) break;
      const start = -arc / (2 * radius), end = (arc / 2 + tab * 0.55) / radius;
      function bounds(rotation) {
        const from = start + rotation, to = end + rotation;
        const angles = [from, to];
        for (let a = Math.ceil(from / (Math.PI / 2)) * (Math.PI / 2); a < to; a += Math.PI / 2) angles.push(a);
        return [Math.sin, Math.cos].map(axis => {
          const coordinates = angles.flatMap(angle => [radius * axis(angle), outer * axis(angle)]);
          return Math.max(...coordinates) - Math.min(...coordinates);
        });
      }
      if (bounds(0)[0] > limit) continue;
      let orientation;
      for (let degrees = 0; degrees <= 90; degrees++) {
        const angle = degrees * Math.PI / 180;
        const [x, y] = bounds(angle);
        if (x <= bedX - 6 && y <= bedY - 6) {
          const score = Math.max(x / (bedX - 6), y / (bedY - 6));
          if (!orientation || score < orientation.score) orientation = { angle, x, y, score };
        }
      }
      if (!orientation) continue;
      for (let rows = 1; rows * sectors <= 120; rows++) {
        const rowHeight = options.height / rows;
        if (rowHeight < tab + 4) break;
        const z = rowHeight + (rows > 1 ? tab * 0.55 : 0);
        if (z > bedZ - 3) continue;
        if (!best || rows * sectors < best.rows * best.sectors ||
            (rows * sectors === best.rows * best.sectors && rows < best.rows)) {
          best = { sectors, rows, rowHeight, arc, tab, gap,
            bounds: [orientation.x, orientation.y, z], rotation: orientation.angle, puzzle: true };
        }
        break;
      }
    }
    if (!best) throw new Error("No cabe un despiece con estos límites. Reduce la pestaña o amplía el volumen permitido.");
    return best;
  }

  function puzzleOutline(w, h, tab, gap, bottomJoint, topJoint, clips = []) {
    const lobe = [[-.5,0],[-.25,0],[-.16,.12],[-.23,.31],[-.22,.45],[-.12,.53],
      [0,.55],[.12,.53],[.22,.45],[.23,.31],[.16,.12],[.25,0],[.5,0]];
    function edge(length, point, joined, female, start, end) {
      if (!joined) return [start, end];
      const curve = lobe.map(([along, depth], i) => {
        const before = lobe[Math.max(0, i-1)], after = lobe[Math.min(i+1, lobe.length-1)];
        const dx = after[0]-before[0], dy = after[1]-before[1];
        const clearance = female ? gap / Math.hypot(dx, dy) : 0;
        return point(length/2 + along*tab - clearance*dy, depth*tab + clearance*dx);
      });
      return [start, ...curve, end];
    }
    const bottom = bottomJoint ? gap : 0;
    const bl=[gap,bottom], br=[w,bottom], tr=[w,h], tl=[gap,h];
    const marks = y => clips.filter(clip => clip.y === y).flatMap(clip => [[clip.from,y],[clip.to,y]]);
    return [
      ...(bottomJoint ? edge(w,(s,d)=>[s,d],true,true,bl,br).slice(0,-1) : [bl,...marks(0)]),
      ...edge(h,(s,d)=>[w+d,s],true,false,br,tr).slice(0,-1),
      ...(topJoint ? edge(w,(s,d)=>[s,h+d],true,false,tl,tr).reverse().slice(0,-1) : [tr,...marks(h).reverse()]),
      ...edge(h,(s,d)=>[d,s],true,true,bl,tl).reverse().slice(0,-1)
    ];
  }

  function ringClipScreenDiameter(ringDiameter, hole, placement) {
    const allowance = placement === "inside" ? hole - 1.7 : 0;
    return Math.round((ringDiameter + allowance) * 10) / 10;
  }

  function ringClipProfile(shadeDiameter, ringDiameter, hole, placement = "outside") {
    const center = (ringDiameter - shadeDiameter - 3.5) / 2;
    if (center < -12 || center > 3) throw new Error("El aro queda demasiado lejos del canto. Acerca el diámetro de la pantalla al del aro.");
    const inner = hole / 2, outer = inner + 1.4;
    const lip = Math.asin(3.08 / hole);
    const lower = -Math.PI + lip, upper = Math.PI - lip;
    const recessed = placement === "inside";
    const overlap = center + outer;
    if (recessed && (overlap < 0.2 || overlap > 1.05)) {
      throw new Error("Para unir el clip directamente al borde, usa el botón Ajustar pantalla.");
    }
    const elevation = recessed ? -outer : outer + 1.6;
    const contact = recessed ? Math.acos(-center / outer) : 0;
    function arc(radius, start, end) {
      const steps = Math.ceil(Math.abs(end - start) * 7);
      return Array.from({ length: steps + 1 }, (_, index) => {
        const angle = start + (end - start) * index / steps;
        return [center + radius * Math.cos(angle), elevation + radius * Math.sin(angle)];
      });
    }
    const profile = recessed ? [
      [0, 0],
      ...arc(outer, contact, upper),
      ...arc(inner, upper, lower),
      ...arc(outer, lower, -contact).slice(0, -1)
    ] : [
      ...arc(outer, -1.12, upper),
      ...arc(inner, upper, lower),
      ...arc(outer, lower, -2.02)
    ];
    return { profile, rise: recessed ? 0 : elevation + outer, reach: outer + Math.abs(center),
      inset: recessed ? outer * (1 + Math.sin(contact)) : 0 };
  }

  function clipIntervals(plan, row) {
    const ring = plan.ring;
    if (!ring) return [];
    const edges = [];
    if (row === 0 && ring.edge !== "top") edges.push(0);
    if (row === plan.rows - 1 && ring.edge !== "bottom") edges.push(plan.rowHeight);
    const step = plan.arc / ring.count;
    if (step < 11 || Math.abs(ring.shift) + 5 > step / 2) {
      throw new Error("Las pestañas se acercan a las juntas. Reduce la cantidad o el desplazamiento.");
    }
    return edges.flatMap(y => Array.from({length: ring.count}, (_, index) => {
      const center = (index + 0.5) * step + ring.shift;
      return { y, from:center-4, to:center+4 };
    }));
  }

  function triangulatePuzzle(points, spacing) {
    function cross(i,j,k) {
      const [a,b,c]=[points[i],points[j],points[k]];
      return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    }
    const boundary=points.map((_,i)=>i);
    const ring=[...boundary];
    let faces=[];
    while (ring.length>3) {
      const ear=ring.findIndex((b,i)=>{
        const a=ring[(i+ring.length-1)%ring.length], c=ring[(i+1)%ring.length];
        return cross(a,b,c)>1e-8 && !ring.some(p=>p!==a&&p!==b&&p!==c&&
          cross(a,b,p)>=-1e-8&&cross(b,c,p)>=-1e-8&&cross(c,a,p)>=-1e-8);
      });
      if (ear<0) throw new Error("No se pudo triangular el encaje. Reduce la pestaña o la holgura.");
      faces.push([ring[(ear+ring.length-1)%ring.length],ring[ear],ring[(ear+1)%ring.length]]);
      ring.splice(ear,1);
    }
    faces.push(ring);
    const key=(a,b)=>Math.min(a,b)+":"+Math.max(a,b);
    for (let pass=0;pass<10;pass++) {
      const mids=new Map(), next=[];
      function midpoint(a,b) {
        const p=points[a],q=points[b];
        if (Math.hypot(p[0]-q[0],p[1]-q[1])<=spacing) return -1;
        const id=key(a,b);
        if(!mids.has(id)) { mids.set(id,points.length);points.push([(p[0]+q[0])/2,(p[1]+q[1])/2]); }
        return mids.get(id);
      }
      for(const [a,b,c] of faces) {
        const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);
        if(ab>=0&&bc>=0&&ca>=0) next.push([a,ab,ca],[ab,b,bc],[ca,bc,c],[ab,bc,ca]);
        else if(ab>=0&&bc>=0) next.push([ab,b,bc],[a,ab,bc],[a,bc,c]);
        else if(bc>=0&&ca>=0) next.push([bc,c,ca],[b,bc,ca],[b,ca,a]);
        else if(ca>=0&&ab>=0) next.push([ca,a,ab],[c,ca,ab],[c,ab,b]);
        else if(ab>=0) next.push([a,ab,c],[ab,b,c]);
        else if(bc>=0) next.push([b,bc,a],[bc,c,a]);
        else if(ca>=0) next.push([c,ca,b],[ca,a,b]);
        else next.push([a,b,c]);
      }
      if(!mids.size) break;
      for(let i=boundary.length-1;i>=0;i--) {
        const mid=mids.get(key(boundary[i],boundary[(i+1)%boundary.length]));
        if(mid!==undefined) boundary.splice(i+1,0,mid);
      }
      faces=next;
    }
    return { faces,boundary };
  }

  function puzzlePiece(options, sample, plan, column, row) {
    const { arc, rowHeight, tab, gap, rows, sectors }=plan;
    const clips=clipIntervals(plan,row);
    const points=puzzleOutline(arc,rowHeight,tab,gap,row>0,row<rows-1,clips);
    const spacing = Math.max(2, Math.sqrt(Math.PI * options.width * options.height / 450000));
    const {faces,boundary}=triangulatePuzzle(points, spacing);
    const radius=options.width/2, border=options.border;
    const bottom=border?.bottom??(border?.width ? border:null);
    const top=border?.top??(border?.width ? border:null);
    const vertices=new Float32Array(points.length*8), triangles=[];
    const clipVertices=[];
    const angleAt = u => (u-arc/2)/radius+(plan.rotation??0);
    for(let i=0;i<points.length;i++) {
      const [u,v]=points[i];
      const worldY=row*rowHeight+v;
      const around=((column+u/arc)/sectors)%1;
      const tone=sample(around,Math.min(1,Math.max(0,1-worldY/options.height)));
      const base=options.min+(options.max-options.min)*(1-tone);
      const thickness=Math.max(edgeThickness(worldY,bottom,base,options.max),edgeThickness(options.height-worldY,top,base,options.max));
      const angle=angleAt(u);
      for(const [layer,r] of [radius+thickness,radius].entries()) {
        const x=Math.sin(angle)*r,z=Math.cos(angle)*r;
        const inset = layer && plan.ring?.inset && clips.some(clip =>
          v===clip.y && u>=clip.from-1e-7 && u<=clip.to+1e-7) ? plan.ring.inset : 0;
        vertices.set([x,v+(v===0?inset:-inset),z,thickness],(layer*points.length+i)*4);
      }
    }
    const offset=points.length;
    for(const [a,b,c] of faces) triangles.push(a,b,c,a+offset,c+offset,b+offset);
    const clipSections=new Map();
    function section(index) {
      if (clipSections.has(index)) return clipSections.get(index);
      const [u,y]=points[index];
      const direction=y===0?-1:1;
      const angle=angleAt(u);
      const profile=[[vertices[index*4+3],0],...plan.ring.profile,[0,-plan.ring.inset]];
      const ids=[index];
      for (const [radial, rise] of plan.ring.profile) {
        ids.push(vertices.length/4+clipVertices.length/4);
        // Negative material tags are used only by the viewer, never by STL.
        clipVertices.push(Math.sin(angle)*(radius+radial),y+direction*rise,Math.cos(angle)*(radius+radial),-8);
      }
      ids.push(index+offset);
      clipSections.set(index,{profile,ids});
      return clipSections.get(index);
    }
    function cap(section, reverse) {
      const {profile,ids}=section;
      const area=profile.reduce((sum,[x,y],i)=>{
        const [nx,ny]=profile[(i+1)%profile.length];
        return sum+x*ny-y*nx;
      },0);
      const order=profile.map((_,i)=>i);
      if(area<0) order.reverse();
      const {faces}=triangulatePuzzle(order.map(i=>profile[i]),Infinity);
      for(const face of faces) {
        const [a,b,c]=face.map(i=>ids[order[i]]);
        if(reverse !== (area<0)) triangles.push(a,c,b);
        else triangles.push(a,b,c);
      }
    }
    for(let i=0;i<boundary.length;i++) {
      const a=boundary[i],b=boundary[(i+1)%boundary.length];
      const [ax,ay]=points[a], [bx,by]=points[b];
      const clip=clips.find(item=>ay===item.y && by===item.y &&
        Math.min(ax,bx)>=item.from-1e-7 && Math.max(ax,bx)<=item.to+1e-7);
      if (!clip) {
        triangles.push(b,a,a+offset,b,a+offset,b+offset);
        continue;
      }
      const first=section(a), second=section(b);
      for(let k=0;k<first.ids.length-1;k++) {
        triangles.push(second.ids[k],first.ids[k],first.ids[k+1],second.ids[k],first.ids[k+1],second.ids[k+1]);
      }
      const start=ax<bx?clip.from:clip.to, end=ax<bx?clip.to:clip.from;
      if(Math.abs(ax-start)<1e-7) cap(first,true);
      if(Math.abs(bx-end)<1e-7) cap(second,false);
    }
    let complete = vertices;
    if (clipVertices.length) {
      complete = new Float32Array(vertices.length + clipVertices.length);
      complete.set(vertices);
      complete.set(clipVertices, vertices.length);
    }
    let bedY=Infinity;
    for(let i=1;i<complete.length;i+=4) bedY=Math.min(bedY,complete[i]);
    return {vertices:complete,triangles:Uint32Array.from(triangles),options,bedY};
  }

  function assembleModular(options, plan, pieces, spread = 0) {
    const vertices = new Float32Array(pieces.reduce((sum, piece) => sum + piece.vertices.length, 0));
    const triangles = new Uint32Array(pieces.reduce((sum, piece) => sum + piece.triangles.length, 0));
    let vertexOffset = 0, indexOffset = 0, bedY = Infinity;
    const printRotation = plan.puzzle ? plan.rotation : plan.rotated ? -Math.PI / 2 : 0;
    for (const [index, piece] of pieces.entries()) {
      const column = index % plan.sectors;
      const row = Math.floor(index / plan.sectors);
      const angle = ((column + 0.5) / plan.sectors - 0.5) * tau - printRotation;
      const c = Math.cos(angle), s = Math.sin(angle);
      const bearing = angle + printRotation;
      const offsetX = Math.sin(bearing) * spread, offsetZ = Math.cos(bearing) * spread;
      const floor = row * plan.rowHeight - options.height / 2 + (plan.puzzle ? 0 : plan.rowHeight / 2) +
        (row - (plan.rows - 1) / 2) * spread;
      for (let i = 0; i < piece.vertices.length; i += 4) {
        const x = piece.vertices[i], y = piece.vertices[i + 1] + floor, z = piece.vertices[i + 2];
        const target = vertexOffset + i;
        vertices[target] = x * c + z * s + offsetX;
        vertices[target + 1] = y;
        vertices[target + 2] = z * c - x * s + offsetZ;
        vertices[target + 3] = piece.vertices[i + 3];
        bedY = Math.min(bedY, y);
      }
      for (const i of piece.triangles) triangles[indexOffset++] = i + vertexOffset / 4;
      vertexOffset += piece.vertices.length;
    }
    return { vertices, triangles, options, bedY };
  }

  return { profiles, build, borderRamp, surfaceWidth, stl, modularPlan, modularPiece, modularClip, modularCoupon, puzzlePlan, puzzlePiece, ringClipProfile, ringClipScreenDiameter, clipIntervals, assembleModular };
})();
if (typeof module !== "undefined") module.exports = LithoGeometry;
