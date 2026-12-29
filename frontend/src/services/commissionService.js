import axios from '../api/axios';

const API_URL = '/commissions/';

const uploadPaymentProof = async (paymentId, formData) => {
    const response = await axios.post(API_URL + 'upload-proof/' + paymentId, formData, {
        headers: {
            'Content-Type': 'multipart/form-data'
        }
    });
    return response.data;
};

const getManagerPayments = async () => {
    const response = await axios.get(API_URL + 'my-payments');
    return response.data;
};

const getPendingPayments = async () => {
    const response = await axios.get(API_URL + 'pending');
    return response.data;
};

const verifyPayment = async (id) => {
    const response = await axios.put(API_URL + 'verify/' + id, {});
    return response.data;
};

const rejectPayment = async (id, reason) => {
    const response = await axios.put(API_URL + 'reject/' + id, { reason });
    return response.data;
};

const commissionService = {
    uploadPaymentProof,
    getManagerPayments,
    getPendingPayments,
    verifyPayment,
    rejectPayment
};

export default commissionService;
