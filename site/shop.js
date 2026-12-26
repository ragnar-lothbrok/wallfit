document.getElementById('try').addEventListener('click', () => {
  const { view } = WallFit.open({
    title: 'Hills on your wall',
    artwork: 'art/hills.svg',
    sizes: [
      { id: 'small', width: 12, height: 18, unit: 'in' },
      { id: 'medium', width: 16, height: 24, unit: 'in' },
      { id: 'large', width: 24, height: 36, unit: 'in' },
    ],
    sampleRoom: { url: 'sample-room.png', width: 82, height: 204, unit: 'cm', corners: __SAMPLE_CORNERS__ },
    onSelect: (choice) => {
      document.querySelector(`input[value="${choice.size.id}"]`).checked = true;
      document.getElementById('picked').textContent = `You picked ${choice.size.label}.`;
    },
  });
  window.wallfit = view;
});
