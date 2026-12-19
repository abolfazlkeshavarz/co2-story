/** The seven trial sentences of phase 2, each with its verdict and argument. */
export interface Trial {
  id: string;
  topic: string;
  sentence: string;
  verdict: string;
  verdictClass: "no" | "partly";
  argument: string[];
  sources: string;
  project: string;
}

export const TRIALS: Trial[] = [
  {
    id: "gamut", topic: "Trichromacy, metamerism, CIE XYZ and xy, primaries and gamut",
    sentence: "An RGB screen can reproduce every colour we can see.",
    verdict: "Disproved", verdictClass: "no",
    argument: [
      "<strong>Trichromacy</strong>: we have three kinds of cone, so any colour sensation is described by three numbers. That is why three primaries can work at all.",
      "<strong>Metamerism</strong>: very different light spectra can give the same three cone responses. A screen never reproduces the spectrum of a sunset, only a metamer of it. That part works.",
      "<strong>But three physical primaries have limits.</strong> In the CIE xy chromaticity diagram, the colours a display can make are the <em>triangle</em> joining its primaries, while the visible colours fill the whole horseshoe. Pure spectral colours lie on the curved edge, outside any triangle made from real primaries.",
      "To match a colour outside the triangle you would need a <em>negative</em> amount of one primary, which a screen cannot emit. It shows the nearest in-gamut colour instead.",
    ],
    sources: "CIE 1931 colour matching functions; Munzner (2014) ch. 10; Ware, <em>Information Visualization: Perception for Design</em>.",
    project: "Every colour on this site is plain sRGB, so what you see is what any ordinary screen can show. Nothing depends on a colour outside the sRGB triangle.",
  },
  {
    id: "average", topic: "Numerical distance versus perceptual difference",
    sentence: "The average of two RGB colours is the colour halfway between them perceptually.",
    verdict: "Disproved", verdictClass: "no",
    argument: [
      "RGB numbers are <strong>gamma-encoded</strong> to spend more bits on dark tones. Averaging the encoded numbers does not average the light: the result is darker than the physical mix.",
      "RGB is also not <strong>perceptually uniform</strong>: the same numerical step is a large change in some regions of colour space and a tiny one in others.",
      "Spaces such as <strong>CIELAB</strong> (or OKLab) were built so that equal distances are roughly equal differences. The “halfway” colour is the one whose distance to each end is equal in that space, measured as ΔE.",
      "So the answer depends on what “halfway” means: numerically in sRGB, physically in linear light, or perceptually in Lab. Only the last is the question the sentence asks.",
    ],
    sources: "Fairchild, <em>Color Appearance Models</em>; CIE 1976 L*a*b*.",
    project: "Continuous colour scales on this site (heatmap, map) come from D3’s sequential schemes, which were designed in perceptual spaces, rather than from mixing two RGB colours by hand.",
  },
  {
    id: "rainbow", topic: "Sequential, diverging and categorical encodings",
    sentence: "The rainbow defence: a rainbow palette reveals more information than a sequential palette.",
    verdict: "Disproved", verdictClass: "no",
    argument: [
      "The defence is that more hues mean more distinguishable levels. But hue has <strong>no natural order</strong>: nothing tells you that green is more than cyan.",
      "In a rainbow, lightness goes up and down. In greyscale (print, low vision) it collapses into confusing bands, and a bright band appears that looks like a feature but is not in the data.",
      "A <strong>sequential</strong> palette changes lightness steadily, so “darker means more” without a legend. A <strong>diverging</strong> palette is for data with a meaningful midpoint. A <strong>categorical</strong> palette is for unordered groups, and only a handful of them.",
      "A rainbow can help in one narrow case: finding a particular value with the help of a legend. For reading shape and magnitude it adds false edges.",
    ],
    sources: "Borland and Taylor (2007), “Rainbow color map (still) considered harmful”; Crameri, Shephard and Heron (2020), <em>Nature Communications</em>.",
    project: "The heatmap and the map use a single-hue sequential scale. The only diverging scale is imported-minus-exported emissions, with a neutral middle at zero. Categorical colours are limited to the nine named countries plus the rest, or to five regions.",
  },
  {
    id: "same", topic: "Luminance versus perceived brightness, contextual effects",
    sentence: "If two marks have the same colour value, they will look the same.",
    verdict: "Disproved", verdictClass: "no",
    argument: [
      "<strong>Simultaneous contrast</strong>: a grey square looks lighter on a dark background and darker on a light one, even though the numbers are identical.",
      "<strong>Luminance is not perceived brightness.</strong> Luminance is a physical quantity; perceived lightness follows a roughly cube-root curve (L* in Lab), and saturated colours look brighter than a grey of equal luminance (the Helmholtz–Kohlrausch effect).",
      "So a colour read from a chart depends on its neighbours. Encoding a precise quantity in colour is unreliable: use position or length for the values that matter, and colour for grouping or a rough level.",
    ],
    sources: "Ware (2012); Munzner (2014); Adelson’s checker-shadow illusion.",
    project: "No chart relies on colour for exact values: bubbles, bars and dots carry the number by position or length, and every mark has a tooltip with the figure.",
  },
  {
    id: "cvd", topic: "Colour-vision differences, number of categories, mark size, redundant encoding",
    sentence: "Colour alone is enough to tell categories apart.",
    verdict: "Disproved", verdictClass: "no",
    argument: [
      "About <strong>1 in 12 men and 1 in 200 women</strong> (of European descent) have a colour-vision difference, most often along the red–green axis. A palette that works for you may collapse for them.",
      "Even with normal vision we can tell only a limited number of hues apart in a legend: rules of thumb range from about six to twelve at the very most, and fewer for <strong>small marks</strong>, where hue discrimination drops.",
      "The fix is <strong>redundant encoding</strong>: repeat the category with something that does not depend on hue, such as direct labels, shape, position, or a dashed versus solid line.",
      "Choose palettes designed for the purpose (Okabe–Ito), vary lightness as well as hue, and test with a simulator.",
    ],
    sources: "Okabe and Ito (2008), colour universal design; Machado, Oliveira and Fernandes (2009), simulation; Munzner (2014).",
    project: "Categorical colours are an Okabe–Ito derived set. Countries are also named by direct labels, legends act as filters, and lines use different dashes where needed.",
  },
  {
    id: "alpha", topic: "Transparency, desaturation, wise use of colours",
    sentence: "Transparency solves overplotting without changing the message.",
    verdict: "Mostly disproved", verdictClass: "partly",
    argument: [
      "Transparency does reveal <strong>density</strong>: where many points overlap the colour builds up. That is its real benefit.",
      "But it also <strong>changes what you see</strong>: overlapping colours blend into new ones that belong to no category, faint isolated points (often the outliers) nearly vanish, and the result depends on the background and on the alpha chosen.",
      "It desaturates every mark, so categories become harder to tell apart. The message “these are two groups” can turn into “this is a purple blob”.",
      "Alternatives: smaller marks, jitter, binning (heatmap or hexagons), or small multiples. Whatever you choose, say so, because the chart is then an estimate of density, not a list of observations.",
    ],
    sources: "Munzner (2014) ch. 13; Wickham, <em>ggplot2</em> (overplotting).",
    project: "Bubbles in Chapter 3 are translucent but also outlined, so overlapping countries remain countable, and the fourth case in phase 3 shows the binned alternative.",
  },
  {
    id: "see", topic: "Pre-attentive processing and change blindness",
    sentence: "We should always trust what we see.",
    verdict: "Disproved", verdictClass: "no",
    argument: [
      "<strong>Pre-attentive processing</strong>: a single item that differs in a simple feature (colour, size, orientation) pops out in a fraction of a second, however many distractors there are. Designers use this on purpose to highlight; but it also means a chart can pull your eye to something unimportant.",
      "Combining two features (a conjunction) breaks the pop-out: search becomes slow and serial.",
      "<strong>Change blindness</strong>: when a change coincides with a blink, a cut or a flash, we often fail to notice even large differences. We see much less than we feel we do.",
      "So a chart that “looks right” is not proof. Check the data, the axes and the baseline; do not rely on a first glance.",
    ],
    sources: "Healey and Enns (2012); Rensink, O’Regan and Clark (1997); Simons and Chabris (1999).",
    project: "Axes start at zero where bars are used, annotations are labelled as editorial, and every number quoted in the text is computed from the data, so a reader does not have to rely on a first impression.",
  },
];
