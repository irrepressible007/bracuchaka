import React, { useState } from 'react';
import api from '../utils/api';

const SOSButton = () => {
    const [sending, setSending] = useState(false);

    // Resolves within 6 seconds whatever happens. Without a limit, a location
    // prompt that nobody answers would stop the alert from ever being sent.
    const findLocation = () => new Promise((resolve) => {
        if (!navigator.geolocation) return resolve('Unknown Location (No GPS Support)');
        const giveUp = setTimeout(() => resolve('Unknown Location (GPS timed out)'), 6000);
        const finish = (location) => { clearTimeout(giveUp); resolve(location); };
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => finish(`${coords.latitude}, ${coords.longitude}`),
            () => finish('Unknown Location (GPS Error)'),
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 }
        );
    });

    const handleSOS = async () => {
        if (!window.confirm('Send an SOS alert to the BRACU Chaka admins?\n\nIf you are in immediate danger, call 999 first.')) return;
        setSending(true);
        try {
            await api.post('/emergency/sos', { location: await findLocation() });
            window.alert('SOS alert sent. The BRACU Chaka admins can see your name, phone number and location.\n\nIn immediate danger, call 999.');
        } catch {
            window.alert('THE SOS ALERT WAS NOT SENT.\n\nPlease call 999 or campus security now.');
        } finally {
            setSending(false);
        }
    };

    return (
        <button
            onClick={handleSOS}
            disabled={sending}
            aria-label="SOS EMERGENCY"
            className="fixed bottom-6 right-4 sm:bottom-8 sm:right-8 bg-red-700 text-white font-bold py-3 px-5 sm:py-4 sm:px-6 rounded-full shadow-lg hover:bg-red-800 border-4 border-red-300 z-30 flex items-center gap-2"
        >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            {sending ? 'SENDING...' : <span>SOS<span className="hidden sm:inline"> EMERGENCY</span></span>}
        </button>
    );
};

export default SOSButton;
