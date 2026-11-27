import { getSettings, saveSettings } from '../../services/settings.service.js';
import { showToast } from '../../components/toast.js';

export const TONE_PRESETS = {
  barrio: {
    name: 'De Barrio y Amiguero',
    consulta: '¡Buenas! ¿Cómo andan? Quería hacer una consulta sobre los productos de Despensa Quique. ¡Muchas gracias!',
    saludo: '¡Hola Despensa Quique! ¿Cómo andás? Te paso mi pedido:',
    pie: 'Avisame cuando lo tengan listo así paso a buscarlo. ¡Muchas gracias!',
    autoReply: '¡Hola! 👋 ¡Qué hacés! Gracias por escribir a Despensa Quique. Ya leímos tu mensaje y en un toque te contestamos para prepararte el pedido o responderte la consulta. ¡Aguantanos unos minutitos!'
  },
  agil: {
    name: 'Ágil y Directo',
    consulta: 'Hola Despensa Quique, quería consultar disponibilidad de unos productos.',
    saludo: 'Hola Despensa Quique, te dejo mi pedido:',
    pie: 'Avisame cuando esté listo para pasar. ¡Gracias!',
    autoReply: '¡Hola! Gracias por escribir a Despensa Quique. Recibimos tu mensaje y en breve te confirmamos disponibilidad para que pases a retirar.'
  },
  profesional: {
    name: 'Profesional y Cordial',
    consulta: 'Hola, buenas tardes. Me comunico desde el catálogo web de Despensa Quique para hacer una consulta. Muchas gracias.',
    saludo: 'Hola Despensa Quique, les comparto el detalle de mi pedido:',
    pie: 'Quedo a la espera de la confirmación para pasar a retirarlo. Muchas gracias.',
    autoReply: '¡Hola! Gracias por comunicarse con Despensa Quique. Recibimos su mensaje y en breve le confirmaremos disponibilidad para coordinar el retiro. ¡Que tenga un excelente día!'
  },
  previa: {
    name: 'Previas y Picadas',
    consulta: '¡Hola gente de Despensa Quique! Quería consultar por bebidas y promos disponibles.',
    saludo: '¡Buenas Despensa Quique! Te dejo el pedido para la previa / picada 🍻:',
    pie: '¡Si salen bien frías mejor! Avisame cuando pueda pasar a buscarlo.',
    autoReply: '¡Esaaa! 🍻 Gracias por escribir a Despensa Quique. Las bebidas ya están en la heladera esperándote 😉. Danos unos minutos y te confirmamos para que pases a buscarlas.'
  },
  moderno: {
    name: 'Moderno y Conciso',
    consulta: 'Hola Despensa Quique, te escribo desde la web para hacer una consulta.',
    saludo: 'Pedido web — Despensa Quique:',
    pie: 'Aguardo confirmación para pasar a retirar. ¡Gracias!',
    autoReply: '¡Hola! Gracias por escribir a Despensa Quique. Recibimos tu pedido y te respondemos a la brevedad para confirmar disponibilidad y retiro.'
  }
};

/**
 * Initializes the settings modal, presets selector, and settings form.
 * @param {Function} [onSettingsSaved] - callback when settings are saved
 */
export function initAdminSettings(onSettingsSaved) {
  const btnSettings = document.getElementById('btn-settings');
  const settingsModal = document.getElementById('settings-modal');
  const cancelSettingsBtn = document.getElementById('cancel-settings-btn');
  const settingsForm = document.getElementById('settings-form');
  const tonePresetSelect = document.getElementById('tone-preset-select');
  const btnCopyAutoReply = document.getElementById('btn-copy-auto-reply');
  const suggestedAutoReplyText = document.getElementById('suggested-auto-reply-text');

  if (btnSettings && settingsModal) {
    btnSettings.addEventListener('click', () => {
      const s = getSettings();
      document.getElementById('setting-wa-number').value = s.whatsapp_number || '';
      document.getElementById('setting-wa-consulta').value = s.mensaje_consulta || '';
      document.getElementById('setting-wa-saludo').value = s.mensaje_pedido_saludo || '';
      document.getElementById('setting-wa-pie').value = s.mensaje_pedido_pie || '';
      const modeSelect = document.getElementById('setting-store-mode');
      if (modeSelect) modeSelect.value = s.store_status_mode || 'auto';
      const noticeInput = document.getElementById('setting-store-notice');
      if (noticeInput) noticeInput.value = s.store_notice || '';
      if (suggestedAutoReplyText) suggestedAutoReplyText.textContent = s.auto_reply || TONE_PRESETS.barrio.autoReply;
      if (tonePresetSelect) tonePresetSelect.value = 'custom';
      settingsModal.showModal();
    });
  }

  if (cancelSettingsBtn && settingsModal) {
    cancelSettingsBtn.addEventListener('click', () => settingsModal.close());
  }

  if (tonePresetSelect) {
    tonePresetSelect.addEventListener('change', (e) => {
      const presetKey = e.target.value;
      const p = TONE_PRESETS[presetKey];
      if (p) {
        document.getElementById('setting-wa-consulta').value = p.consulta;
        document.getElementById('setting-wa-saludo').value = p.saludo;
        document.getElementById('setting-wa-pie').value = p.pie;
        if (suggestedAutoReplyText) suggestedAutoReplyText.textContent = p.autoReply;
      }
    });
  }

  if (btnCopyAutoReply && suggestedAutoReplyText) {
    btnCopyAutoReply.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(suggestedAutoReplyText.textContent.trim());
        showToast('¡Texto para celular copiado al portapapeles!');
      } catch (e) {
        showToast('Seleccioná y copiá el texto manualmente');
      }
    });
  }

  if (settingsForm && settingsModal) {
    settingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('save-settings-btn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Guardando...';

      const newSettings = {
        whatsapp_number: document.getElementById('setting-wa-number').value.trim(),
        mensaje_consulta: document.getElementById('setting-wa-consulta').value.trim(),
        mensaje_pedido_saludo: document.getElementById('setting-wa-saludo').value.trim(),
        mensaje_pedido_pie: document.getElementById('setting-wa-pie').value.trim(),
        store_status_mode: document.getElementById('setting-store-mode')?.value || 'auto',
        store_notice: document.getElementById('setting-store-notice')?.value.trim() || '',
        auto_reply: suggestedAutoReplyText ? suggestedAutoReplyText.textContent.trim() : ''
      };

      const ok = await saveSettings(newSettings);

      saveBtn.disabled = false;
      saveBtn.textContent = 'Guardar Configuración';
      settingsModal.close();

      showToast(ok ? '¡Ajustes de WhatsApp guardados!' : 'Guardado localmente (revisar conexión)');
      if (typeof onSettingsSaved === 'function') onSettingsSaved();
    });
  }
}
