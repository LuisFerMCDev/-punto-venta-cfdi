import React, { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { Modal } from '../components/ui';

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Resaltado simple de XML: tokeniza cada etiqueta del XML original y escapa cada parte
function highlight(xml) {
  const re = /<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)([^>]*?)(\/?)>/g;
  let out = '';
  let last = 0;
  for (const m of xml.matchAll(re)) {
    out += escapeHtml(xml.slice(last, m.index));
    if (m[0].startsWith('<?')) {
      out += `<span class="x-decl">${escapeHtml(m[0])}</span>`;
    } else {
      const attrs = escapeHtml(m[3]).replace(
        /([\w:.-]+)=("[^"]*")/g,
        '<span class="x-attr">$1</span>=<span class="x-val">$2</span>'
      );
      out += `&lt;${m[1]}<span class="x-tag">${m[2]}</span>${attrs}${m[4]}&gt;`;
    }
    last = m.index + m[0].length;
  }
  return out + escapeHtml(xml.slice(last));
}

function attr(xml, name, tag = '') {
  const m = xml.match(new RegExp(`${tag}[^>]*?\\s${name}="([^"]*)"`));
  return m ? m[1] : '—';
}

export default function XmlModal({ data, onClose }) {
  const [copied, setCopied] = useState(false);
  const html = useMemo(() => (data ? highlight(data.xml) : ''), [data]);

  if (!data) return null;

  function download() {
    const blob = new Blob([data.xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CFDI_${data.folio}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(data.xml);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* portapapeles no disponible */
    }
  }

  return (
    <Modal
      open
      size="lg"
      title={`Factura de la venta ${data.folio}`}
      subtitle="Comprobante Fiscal Digital por Internet versión 4.0 (timbrado simulado)"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          <button className="btn btn-primary" onClick={download}>
            <Download size={16} /> Descargar .xml
          </button>
        </>
      }
    >
      <dl className="meta-grid">
        <div><dt>UUID</dt><dd className="mono" title={attr(data.xml, 'UUID')}>{attr(data.xml, 'UUID')}</dd></div>
        <div><dt>Receptor</dt><dd className="mono">{attr(data.xml, 'Rfc', '<cfdi:Receptor')}</dd></div>
        <div><dt>Total</dt><dd className="mono">${attr(data.xml, 'Total')} MXN</dd></div>
        <div><dt>Forma de pago</dt><dd className="mono">{attr(data.xml, 'FormaPago')}</dd></div>
        <div><dt>Método de pago</dt><dd className="mono">{attr(data.xml, 'MetodoPago')}</dd></div>
        <div><dt>Fecha timbrado</dt><dd className="mono">{attr(data.xml, 'FechaTimbrado')}</dd></div>
      </dl>
      <pre className="xml-view" dangerouslySetInnerHTML={{ __html: html }} />
    </Modal>
  );
}
