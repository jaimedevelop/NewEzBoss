// src/pages/clients/components/ClientsCreationModal.tsx

import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Plus, Star, Trash2, X } from 'lucide-react';
import { useAuthContext } from '../../../../contexts/AuthContext';
import {
  createClient,
  updateClient,
  validateClientData,
  formatPhoneNumber,
  type Client,
} from '../../../../services/clients';
import { InputField } from '../../../../mainComponents/forms/InputField';
import { Dropdown } from '../../../../mainComponents/forms/Dropdown';
import { FormField } from '../../../../mainComponents/forms/FormField';
import ModalPortal from '../../../../mainComponents/ui/ModalPortal';
import { appendClientContacts } from '../../../../services/clients/clients.mutations';
import { newDocumentContact } from '../../../../services/clients/clients.types';
import { customerEmailPattern, customerPhoneDigits } from '../../../../utils/customerContact';
import { localPhoneDigits } from '../../../../utils/phoneNumber';

interface ClientsCreationModalProps {
  client: Client | null;
  isDuplicate?: boolean;
  readOnly?: boolean;
  validatePosContact?: boolean;
  /** When false, service-address fields are returned to the caller but not persisted on the client. */
  persistServiceAddress?: boolean;
  snapshotOnly?: boolean;
  appendCompanyContacts?: boolean;
  onCompanyContactsAdded?: (added: { companyName: string; count: number }) => void;
  onClose: () => void;
  /** Returns an estimate editor to its client picker without closing the workflow. */
  onChangeClient?: () => void;
  onSave: (client?: Client) => void | Promise<void>;
}

const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'
];

// Normalize country codes before enforcing the ten local digits. Do not use
// maxLength: the browser would truncate formatted pastes before normalization.
const formatPhoneInput = (value: string) =>
  formatPhoneNumber(localPhoneDigits(value).slice(0, 10));

const ClientsCreationModal: React.FC<ClientsCreationModalProps> = ({
  client,
  isDuplicate = false,
  readOnly = false,
  validatePosContact = false,
  persistServiceAddress = true,
  snapshotOnly = false,
  appendCompanyContacts = false,
  onCompanyContactsAdded,
  onClose,
  onChangeClient,
  onSave,
}) => {
  const formatContactPhone = validatePosContact ? customerPhoneDigits : formatPhoneInput;
  const phoneInputMode = validatePosContact ? 'numeric' : undefined;
  const emailPattern = validatePosContact ? customerEmailPattern : undefined;
  const { currentUser } = useAuthContext();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [contactNotice, setContactNotice] = useState<{ name: string } | null>(null);

  useEffect(() => {
    if (!contactNotice) return;
    const timeout = setTimeout(() => setContactNotice(null), 3500);
    return () => clearTimeout(timeout);
  }, [contactNotice]);

  // Form state
  const [formData, setFormData] = useState({
    billTo: client?.billTo || 'person' as 'person' | 'company',
    contactName: '',
    contactNote: '',
    companyPhone: '',
    invoiceEmail: '',
    additionalContacts: [] as NonNullable<Client['additionalContacts']>,
    name: '',
    email: '',
    phoneMobile: '',
    phoneOther: '',
    companyName: '',
    clientType: '',
    notes: '',
    billingAddress: '',
    billingAddress2: '',
    billingCity: '',
    billingState: '',
    billingZipCode: '',
    billingEqualToService: true,
    serviceAddress: '',
    serviceAddress2: '',
    serviceCity: '',
    serviceState: '',
    serviceZipCode: '',
  });

  const pendingContactFocus = useRef<number | null>(null);

  const loadedClient = useRef<{ id: Client['id']; isDuplicate: boolean } | null>(null);

  // Initialize each editing session once. Background refreshes replace client
  // objects, but must not overwrite the user's unsaved draft.
  useEffect(() => {
    if (loadedClient.current?.id === client?.id &&
        loadedClient.current?.isDuplicate === isDuplicate) return;
    loadedClient.current = { id: client?.id, isDuplicate };
    if (client) {
      const displayPhone = validatePosContact ? customerPhoneDigits : formatPhoneNumber;
      setFormData({
        billTo: client.billTo || 'person',
        contactName: client.contactName || '',
        contactNote: client.contactNote || '',
        companyPhone: displayPhone(client.companyPhone || ''),
        invoiceEmail: client.invoiceEmail || '',
        additionalContacts: (client.additionalContacts || []).map(contact => ({ ...contact, phone: displayPhone(contact.phone) })),
        name: isDuplicate ? `${client.name || ''} (Copy)` : (client.name || ''),
        email: client.email || '',
        phoneMobile: displayPhone(client.phoneMobile || ''),
        phoneOther: displayPhone(client.phoneOther || ''),
        companyName: isDuplicate && client.billTo === 'company' ? `${client.companyName || ''} (Copy)` : client.companyName || '',
        clientType: client.clientType || '',
        notes: client.notes || '',
        billingAddress: client.billingAddress || '',
        billingAddress2: client.billingAddress2 || '',
        billingCity: client.billingCity || '',
        billingState: client.billingState || '',
        billingZipCode: client.billingZipCode || '',
        billingEqualToService: client.billingEqualToService ?? true,
        serviceAddress: client.serviceAddress || '',
        serviceAddress2: client.serviceAddress2 || '',
        serviceCity: client.serviceCity || '',
        serviceState: client.serviceState || '',
        serviceZipCode: client.serviceZipCode || '',
      });
    }
  }, [client, isDuplicate, validatePosContact]);

  const handleChange = (field: string, value: string | boolean) => {
    setFormData(prev => ({
      ...prev,
      ...(field === 'billTo' && value === 'company' && prev.billTo === 'person'
        ? { contactName: prev.contactName || prev.name } : {}),
      ...(field === 'billTo' && value === 'person' && prev.billTo === 'company'
        ? { name: prev.contactName || prev.name } : {}),
      [field]: value,
    }));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentUser) {
      setError('You must be logged in to create a client');
      return;
    }

    const clientForm = {
      ...formData,
      name: formData.billTo === 'company' ? formData.companyName.trim() : formData.name,
      additionalContacts: formData.additionalContacts.filter(contact => contact.name.trim() || contact.phone.trim() || contact.email.trim() || contact.note?.trim()),
    };
    // Validate
    const validation = validateClientData(clientForm);
    if (!validation.isValid) {
      setError(validation.errors.join(', '));
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      let result;
      if (snapshotOnly) {
        const additions = clientForm.additionalContacts.filter(contact => contact[newDocumentContact]);
        if (appendCompanyContacts && clientForm.billTo === 'company' && additions.length) {
          if (!client?.id) throw new Error('Select a saved company client before adding a contact.');
          const result = await appendClientContacts(client.id, additions);
          clientForm.additionalContacts = clientForm.additionalContacts.map(contact => {
            const { [newDocumentContact]: _new, ...saved } = contact;
            return saved;
          });
          // A document save may fail after the profile append. Preserve its confirmed state for Retry.
          setFormData(previous => ({ ...previous, additionalContacts: clientForm.additionalContacts }));
          if (result.companyContactsAdded) onCompanyContactsAdded?.(result.companyContactsAdded);
        }
        await onSave({ ...client, ...clientForm } as Client);
        return;
      }
      if (client?.id && !isDuplicate) {
        // An estimate can have a different service address from the client's
        // default address. In that context, leave those fields on the estimate.
        const clientData = persistServiceAddress
          ? clientForm
          : {
              billTo: clientForm.billTo,
              contactName: clientForm.contactName,
              contactNote: clientForm.contactNote,
              companyPhone: clientForm.companyPhone,
              invoiceEmail: clientForm.invoiceEmail,
              additionalContacts: clientForm.additionalContacts,
              name: clientForm.name,
              email: formData.email,
              phoneMobile: formData.phoneMobile,
              phoneOther: formData.phoneOther,
              companyName: formData.companyName,
              clientType: formData.clientType,
              notes: formData.notes,
              billingAddress: formData.billingAddress,
              billingAddress2: formData.billingAddress2,
              billingCity: formData.billingCity,
              billingState: formData.billingState,
              billingZipCode: formData.billingZipCode,
            };
        result = await updateClient(client.id, clientData);
      } else {
        // Create new client (or duplicate)
        result = await createClient(clientForm, currentUser.uid);
      }

      if (result.success) {
        // Pass back the updated/created client data
        const savedClient = {
          ...client,
          ...clientForm,
          id: result.data || client?.id
        } as Client;
        // Estimate callers may need a second save to attach the client to the
        // estimate. Keep the form in its loading state until that completes.
        await onSave(savedClient);
      } else {
        setError(result.error || 'Failed to save client');
      }
    } catch (err) {
      setError(snapshotOnly && err instanceof Error ? err.message : 'An unexpected error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl max-h-[90dvh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900">
            {isDuplicate ? 'Duplicate Client' : client ? 'Edit Client' : 'Add New Client'}
          </h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <X className="w-6 h-6 text-gray-500" />
          </button>
        </div>

        <div role="status" aria-live="polite" aria-atomic="true" className="shrink-0">
          {contactNotice && (
            <div className="mx-4 sm:mx-6 mt-3 px-3 py-2 rounded-lg bg-green-50 text-green-800 text-sm">
              Main contact switched to {contactNotice.name}
            </div>
          )}
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4">
          <fieldset disabled={readOnly || isSubmitting}>
          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
              {error}
            </div>
          )}

          {/* Basic Information */}
          <div className="mb-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Basic Information</h3>
              <div className="flex items-center gap-2 shrink-0" role="group" aria-label="Bill to">
                <span className="text-sm font-medium text-gray-700">Bill to</span>
                <Dropdown
                  value={formData.billTo}
                  onChange={value => {
                    if (value === 'person' || value === 'company') handleChange('billTo', value);
                  }}
                  options={[{ value: 'person', label: 'Person' }, { value: 'company', label: 'Company' }]}
                  disabled={readOnly || isSubmitting}
                  className="w-36"
                />
              </div>
            </div>
            {formData.billTo === 'company' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <section aria-label="Company Information" className="space-y-4">
                  <h4 className="text-sm font-semibold text-gray-700">Company Information</h4>
              <FormField label="Company Name" htmlFor="billingCompanyName">
                <InputField id="billingCompanyName" value={formData.companyName}
                  onChange={e => handleChange('companyName', e.target.value)} placeholder="ABC Corporation" />
              </FormField>
              <FormField label="Invoice Email" htmlFor="invoiceEmail" optional>
                <InputField id="invoiceEmail" type="email" pattern={emailPattern} value={formData.invoiceEmail}
                  onChange={e => handleChange('invoiceEmail', e.target.value)} placeholder="accounts@example.com" />
                <p className="text-xs text-gray-500 mt-1">Leave blank to use the contact email.</p>
              </FormField>
                  <FormField label="Company Phone Number" htmlFor="companyPhone">
                    <InputField id="companyPhone" type="tel" inputMode={phoneInputMode} value={formData.companyPhone}
                      onChange={e => handleChange('companyPhone', formatContactPhone(e.target.value))}
                      placeholder="(555)-123-4567" />
                  </FormField>
              <FormField label="Client Type" htmlFor="clientType">
                <select
                  id="clientType"
                  value={formData.clientType.trim().toLowerCase()}
                  onChange={(e) => handleChange('clientType', e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                >
                  <option value="" disabled>Select Client Type</option>
                  <option value="residential">Residential</option>
                  <option value="commercial">Commercial</option>
                </select>
              </FormField>
                </section>
                <section aria-label="Main Contact Information" className="space-y-4">
                  <h4 className="text-sm font-semibold text-gray-700">Main Contact Information</h4>
              <FormField label="Contact Name" htmlFor="name">
                <InputField
                  id="name"
                  value={formData.contactName}
                  onChange={(e) => handleChange('contactName', e.target.value)}
                  placeholder="John Smith"
                />
              </FormField>

              <FormField label="Contact Email" htmlFor="email" optional>
                <InputField
                  id="email"
                  type="email" pattern={emailPattern}
                  value={formData.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  placeholder="john@example.com"
                />
              </FormField>

              <FormField label="Contact Number" htmlFor="phoneMobile">
                <InputField
                  id="phoneMobile"
                  type="tel" inputMode={phoneInputMode}
                  value={formData.phoneMobile}
                  onChange={(e) => handleChange('phoneMobile', formatContactPhone(e.target.value))}
                  placeholder="(555)-123-4567"
                />
              </FormField>

              <FormField label="Contact Note" htmlFor="contactNote" optional>
                <InputField id="contactNote" value={formData.contactNote}
                  onChange={e => handleChange('contactNote', e.target.value)} placeholder="Note about the main contact" />
              </FormField>
                </section>
              </div>
            ) : (
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Name" htmlFor="name">
                <InputField
                  id="name"
                  value={formData.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  placeholder="John Smith"
                />
              </FormField>

              <FormField label="Email" htmlFor="email" optional>
                <InputField
                  id="email"
                  type="email" pattern={emailPattern}
                  value={formData.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  placeholder="john@example.com"
                />
              </FormField>

              <FormField label="Mobile Phone" htmlFor="phoneMobile">
                <InputField
                  id="phoneMobile"
                  type="tel" inputMode={phoneInputMode}
                  value={formData.phoneMobile}
                  onChange={(e) => handleChange('phoneMobile', formatContactPhone(e.target.value))}
                  placeholder="(555)-123-4567"
                />
              </FormField>

              <FormField label="Other Phone" htmlFor="phoneOther">
                <InputField
                  id="phoneOther"
                  type="tel" inputMode={phoneInputMode}
                  value={formData.phoneOther}
                  onChange={(e) => handleChange('phoneOther', formatContactPhone(e.target.value))}
                  placeholder="(555)-987-6543"
                />
              </FormField>
              <FormField label="Company Name" htmlFor="companyName">
                <InputField
                  id="companyName"
                  value={formData.companyName}
                  onChange={(e) => handleChange('companyName', e.target.value)}
                  placeholder="ABC Corporation"
                />
              </FormField>
              <FormField label="Client Type" htmlFor="clientType">
                <select
                  id="clientType"
                  value={formData.clientType.trim().toLowerCase()}
                  onChange={(e) => handleChange('clientType', e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                >
                  <option value="" disabled>Select Client Type</option>
                  <option value="residential">Residential</option>
                  <option value="commercial">Commercial</option>
                </select>
              </FormField>
            </div>
            )}

          </div>

          {formData.billTo === 'company' && <div className="mb-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Extra Contacts</h3>
              <button type="button" aria-label="Add Contact" className="p-2 text-orange-600 hover:bg-orange-50 rounded-lg" onClick={() => {
                pendingContactFocus.current = formData.additionalContacts.length;
                setFormData(prev => ({ ...prev,
                additionalContacts: [...prev.additionalContacts, { name: '', phone: '', email: '', note: '', [newDocumentContact]: appendCompanyContacts ? true : undefined }],
              }));
              }}><Plus className="w-5 h-5" aria-hidden="true" /></button>
            </div>
            <div className="overflow-x-auto border border-gray-200 rounded-lg">
              <table aria-label="Extra Contacts" className="w-full table-fixed text-xs">
                <colgroup>
                  <col className="w-20" />
                  <col className="w-[22%]" />
                  <col className="w-[22%]" />
                  <col className="w-[24%]" />
                  <col className="w-[20%]" />
                </colgroup>
                <thead className="bg-gray-50 text-left text-gray-600">
                  <tr>{['Contact #', 'Name', 'Phone Number', 'Email', 'Note (optional)'].map(label =>
                    <th key={label} scope="col" className="px-1.5 py-2 font-medium break-words">{label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {formData.additionalContacts.map((contact, index) => <tr key={index}>
                    <th scope="row" className="px-1.5 py-2 text-left font-normal">
                      <div className="flex items-center gap-1 whitespace-nowrap">
                      <span>{index + 2}</span>
                  <button type="button" title="Use as Main Contact" aria-label={`Use Contact ${index + 2} as Main Contact`} className="shrink-0 p-1 text-orange-600 hover:bg-orange-50 rounded focus-visible:ring-2 focus-visible:ring-orange-500" onClick={() => {
                    setContactNotice({ name: contact.name.trim() || contact.email.trim() || contact.phone.trim() || `Contact ${index + 2}` });
                    setFormData(prev => ({ ...prev,
                    contactName: contact.name, phoneMobile: contact.phone, email: contact.email, contactNote: contact.note || '',
                    additionalContacts: prev.additionalContacts.map((item, i) => i === index ? { name: prev.contactName, phone: prev.phoneMobile, email: prev.email, note: prev.contactNote } : item),
                  }));
                  }}><Star className="w-3.5 h-3.5" aria-hidden="true" /></button>
                  <button type="button" title="Remove" aria-label={`Remove Contact ${index + 2}`} className="p-1 text-red-600 hover:bg-red-50 rounded focus-visible:ring-2 focus-visible:ring-red-500" onClick={() => setFormData(prev => ({ ...prev,
                    additionalContacts: prev.additionalContacts.filter((_, i) => i !== index),
                  }))}><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                      </div>
                    </th>
                    {(['name', 'phone', 'email', 'note'] as const).map(field => <td key={field} className="px-1 py-2">
                  <input id={`contact-${index}-${field}`}
                    aria-label={`Contact ${index + 2} ${field}`}
                    className="w-full min-w-0 px-1.5 py-1.5 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-orange-500 focus:border-orange-500"
                    ref={field === 'name' ? input => {
                      if (input && pendingContactFocus.current === index) {
                        input.focus();
                        pendingContactFocus.current = null;
                      }
                    } : undefined} type={field === 'phone' ? 'tel' : field === 'email' ? 'email' : 'text'}
                    inputMode={field === 'phone' ? phoneInputMode : undefined}
                    pattern={field === 'email' ? emailPattern : undefined}
                    value={contact[field] || ''} onChange={e => {
                      const value = field === 'phone' ? formatContactPhone(e.target.value) : e.target.value;
                      setFormData(prev => ({ ...prev, additionalContacts: prev.additionalContacts.map((item, i) => i === index ? { ...item, [field]: value } : item) }));
                      setError('');
                    }} />
                    </td>)}
                  </tr>)}
                  {formData.additionalContacts.length === 0 && <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-gray-500">No extra contacts. Use + to add one.</td>
                  </tr>}
                </tbody>
              </table>
            </div>
          </div>}

          {/* Billing Address */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Billing Address</h3>
            <div className="space-y-4">
              <FormField label="Address" htmlFor="billingAddress">
                <InputField
                  id="billingAddress"
                  value={formData.billingAddress}
                  onChange={(e) => handleChange('billingAddress', e.target.value)}
                  placeholder="123 Main St"
                />
              </FormField>

              <FormField label="Address 2" htmlFor="billingAddress2">
                <InputField
                  id="billingAddress2"
                  value={formData.billingAddress2}
                  onChange={(e) => handleChange('billingAddress2', e.target.value)}
                  placeholder="Apt, Suite, Unit, Building, Floor, etc."
                />
              </FormField>

              <div className="grid grid-cols-3 gap-4">
                <FormField label="City" htmlFor="billingCity">
                  <InputField
                    id="billingCity"
                    value={formData.billingCity}
                    onChange={(e) => handleChange('billingCity', e.target.value)}
                    placeholder="Tampa"
                  />
                </FormField>

                <FormField label="State" htmlFor="billingState">
                  <select
                    id="billingState"
                    value={formData.billingState}
                    onChange={(e) => handleChange('billingState', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                  >
                    <option value="">Select State</option>
                    {US_STATES.map(state => (
                      <option key={state} value={state}>{state}</option>
                    ))}
                  </select>
                </FormField>

                <FormField label="Zip Code" htmlFor="billingZipCode">
                  <InputField
                    id="billingZipCode"
                    value={formData.billingZipCode}
                    onChange={(e) => handleChange('billingZipCode', e.target.value)}
                    placeholder="33601"
                  />
                </FormField>
              </div>
            </div>
          </div>

          {/* Service Address Toggle */}
          <div className="mb-6">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={!formData.billingEqualToService}
                onChange={(e) => handleChange('billingEqualToService', !e.target.checked)}
                className="w-4 h-4 text-orange-600 border-gray-300 rounded focus:ring-orange-500"
              />
              <span className="text-sm font-medium text-gray-700">
                Service address is different from billing address
              </span>
            </label>
          </div>

          {/* Service Address (conditional) */}
          {!formData.billingEqualToService && (
            <div className="mb-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Service Address</h3>
              <div className="space-y-4">
                <FormField label="Address" htmlFor="serviceAddress">
                  <InputField
                    id="serviceAddress"
                    value={formData.serviceAddress}
                    onChange={(e) => handleChange('serviceAddress', e.target.value)}
                    placeholder="456 Oak Ave"
                  />
                </FormField>

                <FormField label="Address 2" htmlFor="serviceAddress2">
                  <InputField
                    id="serviceAddress2"
                    value={formData.serviceAddress2}
                    onChange={(e) => handleChange('serviceAddress2', e.target.value)}
                    placeholder="Apt, Suite, Unit, Building, Floor, etc."
                  />
                </FormField>

                <div className="grid grid-cols-3 gap-4">
                  <FormField label="City" htmlFor="serviceCity">
                    <InputField
                      id="serviceCity"
                      value={formData.serviceCity}
                      onChange={(e) => handleChange('serviceCity', e.target.value)}
                      placeholder="Tampa"
                    />
                  </FormField>

                  <FormField label="State" htmlFor="serviceState">
                    <select
                      id="serviceState"
                      value={formData.serviceState}
                      onChange={(e) => handleChange('serviceState', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                    >
                      <option value="">Select State</option>
                      {US_STATES.map(state => (
                        <option key={state} value={state}>{state}</option>
                      ))}
                    </select>
                  </FormField>

                  <FormField label="Zip Code" htmlFor="serviceZipCode">
                    <InputField
                      id="serviceZipCode"
                      value={formData.serviceZipCode}
                      onChange={(e) => handleChange('serviceZipCode', e.target.value)}
                      placeholder="33601"
                    />
                  </FormField>
                </div>
              </div>
            </div>
          )}

          <div className="mb-6">
            <FormField label="Notes" htmlFor="notes">
              <textarea
                id="notes"
                value={formData.notes}
                onChange={(e) => handleChange('notes', e.target.value)}
                placeholder="Additional notes about this client..."
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                rows={3}
              />
            </FormField>
          </div>
          </fieldset>
        </form>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-between gap-3">
          {!readOnly && onChangeClient ? (
            <button
              type="button"
              onClick={onChangeClient}
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-2 py-2 text-gray-700 hover:text-gray-900 disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Change Client
            </button>
          ) : <span />}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
            {!readOnly && <button
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Saving...' : isDuplicate ? 'Create Duplicate' : client ? 'Update Client' : 'Create Client'}
              </button>}
          </div>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
};

export default ClientsCreationModal;
