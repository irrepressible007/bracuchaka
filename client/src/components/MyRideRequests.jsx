
import React, { useState, useEffect } from 'react';
import api, { errorMessage } from '../utils/api';
import toast from '../utils/toast';

// version: change this number to load the list again
const MyRideRequests = ({ version = 0, onChange }) => {
    const [myRequests, setMyRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        api.get('/rides/requests/my')
            .then((res) => { setMyRequests(res.data.slice(0, 5)); setError(null); })
            .catch((err) => setError(errorMessage(err, 'Failed to load your ride requests.')))
            .finally(() => setLoading(false));
    }, [version]);

    const handleCancel = async (id) => {
        if (!window.confirm('Are you sure you want to cancel this request?')) return;
        try {
            await api.put(`/rides/request/${id}/cancel`);
            setMyRequests((prev) => prev.map((req) => (req._id === id ? { ...req, status: 'cancelled' } : req)));
            toast('Ride request cancelled.');
            onChange?.();
        } catch (err) {
            toast(errorMessage(err, 'Failed to cancel the request.'), 'error');
        }
    };

    if (loading) return <div className="text-gray-500">Loading your requests...</div>;
    if (error) return <div className="text-red-500">{error}</div>;

    if (myRequests.length === 0) {
        return <p className="text-gray-500">You haven't made any ride requests yet.</p>;
    }

    return (
        <div className="bg-white rounded-lg shadow-md p-6 mt-6">
            <h2 className="text-xl font-bold mb-4 text-gray-800">Recent Ride Requests</h2>
            <div className="space-y-4">
                {myRequests.map(request => (
                    <div key={request._id} className="border border-gray-200 rounded-lg p-4 flex flex-col md:flex-row justify-between items-start md:items-center bg-gray-50 hover:bg-gray-100 transition-colors">
                        <div className="mb-4 md:mb-0">
                            <div className="flex items-center space-x-2 mb-1">
                                <span className={`px-2 py-1 text-xs font-bold rounded uppercase ${request.status === 'pending' ? 'bg-yellow-200 text-yellow-800' :
                                    request.status === 'accepted' ? 'bg-green-200 text-green-800' :
                                        request.status === 'cancelled' ? 'bg-red-200 text-red-800' :
                                            'bg-gray-200 text-gray-800'
                                    }`}>
                                    {request.status.replace('_', ' ')}
                                </span>
                                <span className="text-xs text-gray-500">
                                    {new Date(request.createdAt).toLocaleDateString()}
                                </span>
                            </div>
                            <p className="text-gray-800 font-medium">
                                <span className="text-gray-500 text-sm">From:</span> {request.startLocation}
                                <span className="mx-2">→</span>
                                <span className="text-gray-500 text-sm">To:</span> {request.destination}
                            </p>
                        </div>

                        {request.status === 'pending' && (
                            <button
                                onClick={() => handleCancel(request._id)}
                                className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white text-sm font-bold rounded transition-colors"
                            >
                                Cancel Request
                            </button>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

export default MyRideRequests;
