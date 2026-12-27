const form = document.querySelector('#tryon-form');
const modelInput = document.querySelector('#model');
const garmentInput = document.querySelector('#garment');
const generateButton = document.querySelector('#generate');
const resultSection = document.querySelector('#result-section');
const resultImage = document.querySelector('#result-image');
const statusText = document.querySelector('#status');
const loader = document.querySelector('#loader');
const downloadLink = document.querySelector('#download');
const message = document.querySelector('#message');

function showPreview(input, target) {
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 7 * 1024 * 1024) {
      input.value = '';
      message.textContent = 'Each image must be 7 MB or smaller.';
      return;
    }
    const url = URL.createObjectURL(file);
    target.innerHTML = '';
    const img = document.createElement('img');
    img.src = url;
    img.alt = 'Selected upload preview';
    target.append(img);
    message.textContent = '';
  });
}
showPreview(modelInput, document.querySelector('#model-preview'));
showPreview(garmentInput, document.querySelector('#garment-preview'));

function extractImageUrl(data) {
  const candidates = [];
  const walk = value => {
    if (!value) return;
    if (typeof value === 'string' && /^https?:\/\//i.test(value)) candidates.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(data);
  return candidates.find(url => /\.(png|jpe?g|webp)(\?|$)/i.test(url)) || candidates[0];
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  message.textContent = '';
  if (!modelInput.files[0] || !garmentInput.files[0]) return;
  generateButton.disabled = true;
  generateButton.querySelector('span').textContent = 'Generating…';
  resultSection.hidden = false;
  resultImage.hidden = true;
  downloadLink.hidden = true;
  loader.hidden = false;
  statusText.hidden = false;
  statusText.textContent = 'Sending your two images to FASHN…';
  resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    const body = new FormData();
    body.append('model', modelInput.files[0]);
    body.append('garment', garmentInput.files[0]);
    const response = await fetch('/api/try-on', { method: 'POST', body });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Generation failed.');
    const id = data.id || data.run_id;
    if (!id) throw new Error('FASHN did not return a run ID. Please try again.');
    statusText.textContent = 'Generating your outfit…';
    let finalData = null;
    let done = false;
    for (let attempt = 0; attempt < 180; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const poll = await fetch(`/api/status/${encodeURIComponent(id)}`);
      if (!poll.ok) throw new Error('Could not check generation status. Please try again.');
      finalData = await poll.json();
      if (finalData.status === 'completed') { done = true; break; }
      if (finalData.status === 'failed') throw new Error(finalData.error?.message || 'FASHN generation failed.');
    }
    if (!done) throw new Error('Generation is taking longer than expected. Please try again.');
    const url = extractImageUrl(finalData);
    if (!url) throw new Error('FASHN returned no image URL. Check the server logs and API response format.');
    resultImage.src = url;
    resultImage.hidden = false;
    resultImage.onload = () => {
      loader.hidden = true;
      statusText.hidden = true;
      downloadLink.href = url;
      downloadLink.hidden = false;
    };
    resultImage.onerror = () => { loader.hidden = true; statusText.textContent = 'The generated image could not be loaded. Please try again.'; };
  } catch (error) {
    loader.hidden = true;
    statusText.hidden = true;
    message.textContent = error.message;
  } finally {
    generateButton.disabled = false;
    generateButton.querySelector('span').textContent = 'Generate new outfit';
  }
});

document.querySelector('#reset').addEventListener('click', () => {
  form.reset();
  for (const [id, label, sub] of [['model-preview','Upload your base image','Person wearing the current outfit'],['garment-preview','Upload clothing image','Product photo, flat lay or worn outfit']]) {
    const target = document.getElementById(id);
    target.innerHTML = `<div class="upload-icon">＋</div><strong>${label}</strong><small>${sub}</small>`;
  }
  resultImage.hidden = true;
  downloadLink.hidden = true;
  resultSection.hidden = true;
  message.textContent = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
