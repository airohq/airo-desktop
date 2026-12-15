// Head geometry and expression presets from adlc/brand/agent/agent.js.
var SLATE = "#18233a",
  VIOLET = "#6b46d6",
  LIGHT = "#8f6cf0";
// How far a shape may go. head() clamps to these.
var LIMIT = { corner: 4, bowMin: 1, bowMax: 4, tilt: 6 };

// The two drawings of the head, on a 64-unit grid. k is the face's size
// as a share of the head. shift is how much further the eyes move than
// the face.
var SIZE = {
  large: {
    w: 56,
    h: 38,
    pad: 4,
    k: 0.6,
    r: 7,
    ew: 6.4,
    eh: 10,
    er: 2,
    shift: [2.5, 1.5],
    gradient: true,
  },
  small: {
    w: 56,
    h: 44,
    pad: 8,
    k: 0.55,
    r: 9,
    ew: 8,
    eh: 13,
    er: 2.5,
    shift: [1.5, 1],
    gradient: false,
  },
};

// A mood sets the shape and the eyes, inside the limits. corners: [dx, dy]
// for top-left, top-right, bottom-right, bottom-left. slant > 0 leans the
// eyes in at the bottom (\ /).
var MOODS = [
  {
    name: "Calm",
    bow: 2.7,
    tilt: 0,
    corners: [
      [0, 0],
      [0, 0],
      [-3.6, 0],
      [3.6, 0],
    ],
    open: 1,
    smile: 0,
    slant: 0,
    wink: 0,
  },
  {
    name: "Happy",
    bow: 3.6,
    tilt: -4,
    corners: [
      [-1, -1],
      [1, -1],
      [-3, 0],
      [3, 0],
    ],
    open: 0.95,
    smile: 1,
    slant: 0,
    wink: 0,
  },
  {
    name: "Focused",
    bow: 1.4,
    tilt: 0,
    corners: [
      [3, 0],
      [3, 0],
      [-1, 0],
      [-1, 0],
    ],
    open: 0.5,
    smile: 0,
    slant: 5,
    wink: 0,
  },
  {
    name: "Surprised",
    bow: 4,
    tilt: 0,
    corners: [
      [-2, -2],
      [2, -2],
      [2, 2],
      [-2, 2],
    ],
    open: 1.3,
    smile: 0,
    slant: 0,
    wink: 0,
  },
  {
    name: "Sleepy",
    bow: 3,
    tilt: 5,
    corners: [
      [2, 3],
      [-2, 3],
      [1, 0],
      [-1, 0],
    ],
    open: 0.14,
    smile: 0,
    slant: 0,
    wink: 0,
  },
  {
    name: "Worried",
    bow: 2,
    tilt: -3,
    corners: [
      [3.5, 1],
      [-3.5, 1],
      [0, 0],
      [0, 0],
    ],
    open: 0.9,
    smile: 0,
    slant: -12,
    wink: 0,
  },
  {
    name: "Wink",
    bow: 3.2,
    tilt: 6,
    corners: [
      [-1, 0],
      [1, -2],
      [-3.6, 0],
      [3.6, 0],
    ],
    open: 1,
    smile: 0,
    slant: 0,
    wink: 1,
  },
];

var f = function (n) {
  return +n.toFixed(2);
};
var clamp = function (x, a, b) {
  return Math.min(b, Math.max(a, x));
};
var lerp = function (a, b, t) {
  return a + (b - a) * t;
};

// The outline through four corners. Each side bows out by bow; each corner
// is rounded by r, except the pointer (sharp: 0 top-left, clockwise, or -1
// for none). A corner's control point is where the two sides' end tangents
// meet, so the outline has no kink.
function soft(p, r, sharp, bow) {
  var c = [
    (p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4,
    (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4,
  ];
  var edge = p.map(function (a, i) {
    var b = p[(i + 1) % 4],
      d = [b[0] - a[0], b[1] - a[1]],
      l = Math.hypot(d[0], d[1]),
      u = [d[0] / l, d[1] / l];
    var ra = i === sharp ? 0 : r,
      rb = (i + 1) % 4 === sharp ? 0 : r,
      m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    var n = [u[1], -u[0]];
    if ((m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] < 0) n = [-n[0], -n[1]];
    return {
      from: [a[0] + u[0] * ra, a[1] + u[1] * ra],
      to: [b[0] - u[0] * rb, b[1] - u[1] * rb],
      mid: [m[0] + n[0] * bow, m[1] + n[1] * bow],
    };
  });
  var meet = function (a, b, c2, d) {
    var r1 = [b[0] - a[0], b[1] - a[1]],
      r2 = [d[0] - c2[0], d[1] - c2[1]],
      k = r1[0] * r2[1] - r1[1] * r2[0];
    var t = ((c2[0] - a[0]) * r2[1] - (c2[1] - a[1]) * r2[0]) / k;
    return [a[0] + r1[0] * t, a[1] + r1[1] * t];
  };
  var d = "M" + f(edge[0].from[0]) + " " + f(edge[0].from[1]);
  edge.forEach(function (e, i) {
    var nx = edge[(i + 1) % 4];
    d +=
      "Q" +
      f(e.mid[0]) +
      " " +
      f(e.mid[1]) +
      " " +
      f(e.to[0]) +
      " " +
      f(e.to[1]);
    if ((i + 1) % 4 !== sharp) {
      var k = meet(e.mid, e.to, nx.mid, nx.from);
      d +=
        "Q" +
        f(k[0]) +
        " " +
        f(k[1]) +
        " " +
        f(nx.from[0]) +
        " " +
        f(nx.from[1]);
    }
  });
  return d + "Z";
}

var gradient = function (id, x2, y2, from, to) {
  return (
    '<linearGradient id="' +
    id +
    '" x1="0" y1="0" x2="' +
    x2 +
    '" y2="' +
    y2 +
    '"><stop offset="0" stop-color="' +
    from +
    '"/><stop offset="1" stop-color="' +
    to +
    '"/></linearGradient>'
  );
};

// The head, as the inside of an <svg viewBox="0 0 64 64">. s is a mood's
// values plus look: [x, y] from -1 to 1, sharp: the pointer corner, and
// blink. What s leaves out is calm, looking straight, pointer bottom
// right. body sets the head's color where the page is violet itself. id
// names the gradient and the clip, and must be unique on a page.
function head(s, size, id) {
  var z = SIZE[size || "large"],
    calm = MOODS[0];

  var v = function (k, d) {
    return s && s[k] !== undefined ? s[k] : d;
  };
  var corners = v("corners", calm.corners),
    look = v("look", [0, 0]),
    sharp = v("sharp", 2);
  var open = v("open", 1),
    smile = v("smile", 0),
    slant = v("slant", 0),
    wink = v("wink", 0);
  var bow = clamp(v("bow", calm.bow), LIMIT.bowMin, LIMIT.bowMax);
  var base = [
    [32 - z.w / 2, 32 - z.h / 2],
    [32 + z.w / 2, 32 - z.h / 2],
    [32 + z.w / 2, 32 + z.h / 2],
    [32 - z.w / 2, 32 + z.h / 2],
  ];
  var pts = base.map(function (b, i) {
    return [
      b[0] + clamp(corners[i][0], -LIMIT.corner, LIMIT.corner),
      b[1] + clamp(corners[i][1], -LIMIT.corner, LIMIT.corner),
    ];
  });
  // The face: the head at k, moved to where the head looks.
  var tx = (look[0] * (z.w - 2 * z.pad - z.w * z.k)) / 2,
    ty = (look[1] * (z.h - 2 * z.pad - z.h * z.k)) / 2;
  var face = pts.map(function (p) {
    return [32 + (p[0] - 32) * z.k + tx, 32 + (p[1] - 32) * z.k + ty];
  });
  var facePath = soft(face, z.r * z.k, sharp, bow * z.k);
  var ex = 32 + tx + look[0] * z.shift[0],
    ey = 32 + ty + look[1] * z.shift[1];
  var eye = function (side) {
    var o = side > 0 ? lerp(open, 0.14, wink) : open;
    var h = Math.max(1.2, z.eh * o * (v("blink", false) ? 0.12 : 1)),
      R = z.ew * 1.15;
    // A smile cuts the eye from below with a circle in the face's color.
    var cut =
      smile > 0.02
        ? '<circle cx="0" cy="' +
          f(h / 2 + R - smile * h * 0.6) +
          '" r="' +
          f(R) +
          '" fill="#fff"/>'
        : "";
    return (
      '<g transform="translate(' +
      f(ex + side * z.ew) +
      " " +
      f(ey) +
      ") rotate(" +
      f(side * slant) +
      ')">' +
      '<rect x="' +
      f(-z.ew / 2) +
      '" y="' +
      f(-h / 2) +
      '" width="' +
      z.ew +
      '" height="' +
      f(h) +
      '" rx="' +
      f(Math.min(z.er, h / 2)) +
      '" fill="' +
      SLATE +
      '"/>' +
      cut +
      "</g>"
    );
  };
  return (
    (z.gradient
      ? "<defs>" + gradient(id + "-g", 1, 0, VIOLET, LIGHT) + "</defs>"
      : "") +
    '<clipPath id="' +
    id +
    '-c"><path d="' +
    facePath +
    '"/></clipPath>' +
    '<g transform="rotate(' +
    f(clamp(v("tilt", 0), -LIMIT.tilt, LIMIT.tilt)) +
    ' 32 32)">' +
    '<path d="' +
    soft(pts, z.r, sharp, bow) +
    '" fill="' +
    v("body", z.gradient ? "url(#" + id + "-g)" : VIOLET) +
    '"/>' +
    '<path d="' +
    facePath +
    '" fill="#fff"/>' +
    '<g clip-path="url(#' +
    id +
    '-c)">' +
    eye(-1) +
    eye(1) +
    "</g></g>"
  );
}

export { head, MOODS };
