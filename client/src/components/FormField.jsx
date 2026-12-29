import React from 'react';

// A labelled text box. It must be defined outside the page component: a component
// created inside another one is rebuilt on every key press and loses focus.
const FormField = ({ label, name, type = 'text', ...props }) => (
  <div>
    <label htmlFor={name} className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
    <input id={name} name={name} type={type} className="input-field" {...props} />
  </div>
);

export default FormField;
