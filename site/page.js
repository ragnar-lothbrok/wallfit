window.wallfit = WallFit.mount('#app', {
  artworks: [
    { url: 'art/hills.svg', name: 'Hills' },
    { url: 'art/shapes.svg', name: 'Shapes' },
    { url: 'art/coast.svg', name: 'Coast' },
  ],
  sampleRoom: { url: 'sample-room.png', width: 82, height: 204, unit: 'cm', corners: __SAMPLE_CORNERS__ },
});
