import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { FileUploader } from '../../components/ui/FileUploader';
import { useToast } from '../../components/ui/ToastContext';
import { ROUTES } from '../../config/constants';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { ApiError } from '../../lib/apiClient';
import {
  createCar,
  fetchBranches,
  fetchCatalogData,
  fetchCategories,
  type BranchItem,
  type CatalogDataResponse,
  type CategoryItem,
} from './fleetApi';

const registerCarSchema = z.object({
  brandID: z.string().optional(),
  modelID: z.string().min(1, 'Model is required'),
  categoryID: z.string().min(1, 'Category is required'),
  branchID: z.string().min(1, 'Branch is required'),
  plate: z.string().trim().min(2, 'Plate number is required').max(20),
  color: z.string().trim().max(50).optional(),
  fuelType: z.enum(['Gas', 'Diesel', 'Electric', 'Hybrid']),
  transmission: z.enum(['Manual', 'Automatic']),
  status: z.enum(['Available', 'Maintenance', 'Inactive']),
  currentMileage: z.coerce.number().int().min(0, 'Mileage must be 0 or greater'),
  insuranceExpiry: z.string().optional(),
  registrationExpiry: z.string().optional(),
  inspectionExpiry: z.string().optional(),
  nextServiceDate: z.string().optional(),
  nextServiceMileage: z.string().optional(),
  initialImageUrl: z.string().trim().max(500).optional(),
});

type RegisterCarFormValues = z.input<typeof registerCarSchema>;

export function RegisterCarPage() {
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [catalog, setCatalog] = useState<CatalogDataResponse | null>(null);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<RegisterCarFormValues>({
    resolver: zodResolver(registerCarSchema),
    defaultValues: {
      brandID: '',
      modelID: '',
      categoryID: '',
      branchID: '',
      plate: '',
      color: '',
      fuelType: 'Gas',
      transmission: 'Manual',
      status: 'Available',
      currentMileage: 0,
      insuranceExpiry: '',
      registrationExpiry: '',
      inspectionExpiry: '',
      nextServiceDate: '',
      nextServiceMileage: '',
      initialImageUrl: '',
    },
  });

  useUnsavedChanges(isDirty);

  const selectedBrandId = watch('brandID');

  useEffect(() => {
    Promise.all([fetchCatalogData(), fetchBranches(), fetchCategories()])
      .then(([catData, brRes, catRes]) => {
        setCatalog(catData);
        setBranches(brRes.items.filter((b) => b.isActive === 1));
        setCategories(catRes.items);
      })
      .catch(() => setServerError('Failed to load form options'));
  }, []);

  const filteredModels = useMemo(() => {
    if (!catalog) return [];
    if (!selectedBrandId) return catalog.models;
    return catalog.models.filter((m) => m.brandID === Number(selectedBrandId));
  }, [catalog, selectedBrandId]);

  async function onSubmit(raw: RegisterCarFormValues) {
    setServerError(null);
    const parsed = registerCarSchema.parse(raw);
    try {
      await createCar({
        modelID: Number(parsed.modelID),
        categoryID: Number(parsed.categoryID),
        branchID: Number(parsed.branchID),
        plate: parsed.plate,
        color: parsed.color || null,
        fuelType: parsed.fuelType,
        transmission: parsed.transmission,
        status: parsed.status,
        currentMileage: parsed.currentMileage,
        insuranceExpiry: parsed.insuranceExpiry || null,
        registrationExpiry: parsed.registrationExpiry || null,
        inspectionExpiry: parsed.inspectionExpiry || null,
        nextServiceDate: parsed.nextServiceDate || null,
        nextServiceMileage: parsed.nextServiceMileage ? Number(parsed.nextServiceMileage) : null,
        initialImageUrl: parsed.initialImageUrl || null,
      });
      showSuccess('Vehicle registered successfully');
      navigate(ROUTES.CARS_MANAGE);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to register car';
      setServerError(msg);
      showError(msg);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Register New Car</h1>
        <p className="text-sm text-slate-500">Add a vehicle to the fleet with specs and compliance dates.</p>
      </div>

      {serverError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Brand</label>
            <select
              {...register('brandID', {
                onChange: () => setValue('modelID', ''),
              })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="">All brands</option>
              {catalog?.brands.map((b) => (
                <option key={b.brandID} value={b.brandID}>
                  {b.brandName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Model <span className="text-red-500">*</span>
            </label>
            <select
              {...register('modelID')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="">Select model</option>
              {filteredModels.map((m) => (
                <option key={m.modelID} value={m.modelID}>
                  {m.modelName}
                </option>
              ))}
            </select>
            {errors.modelID && <p className="mt-1 text-xs text-red-600">{errors.modelID.message}</p>}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Category <span className="text-red-500">*</span>
            </label>
            <select
              {...register('categoryID')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="">Select category</option>
              {categories.map((c) => (
                <option key={c.categoryID} value={c.categoryID}>
                  {c.categoryName}
                </option>
              ))}
            </select>
            {errors.categoryID && <p className="mt-1 text-xs text-red-600">{errors.categoryID.message}</p>}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Branch <span className="text-red-500">*</span>
            </label>
            <select
              {...register('branchID')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="">Select branch</option>
              {branches.map((b) => (
                <option key={b.branchID} value={b.branchID}>
                  {b.branchName} ({b.cityName})
                </option>
              ))}
            </select>
            {errors.branchID && <p className="mt-1 text-xs text-red-600">{errors.branchID.message}</p>}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Plate number <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              maxLength={20}
              {...register('plate')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
            {errors.plate && <p className="mt-1 text-xs text-red-600">{errors.plate.message}</p>}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Color</label>
            <input
              type="text"
              maxLength={50}
              {...register('color')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Fuel type</label>
            <select
              {...register('fuelType')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="Gas">Gas</option>
              <option value="Diesel">Diesel</option>
              <option value="Electric">Electric</option>
              <option value="Hybrid">Hybrid</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Transmission</label>
            <select
              {...register('transmission')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="Manual">Manual</option>
              <option value="Automatic">Automatic</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Status</label>
            <select
              {...register('status')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="Available">Available</option>
              <option value="Maintenance">Maintenance</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Current mileage (km) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min={0}
              {...register('currentMileage')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
            {errors.currentMileage && (
              <p className="mt-1 text-xs text-red-600">{errors.currentMileage.message}</p>
            )}
          </div>
        </div>

        <fieldset className="space-y-4 border-t border-slate-100 pt-4">
          <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Compliance &amp; Service (optional)
          </legend>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Insurance expiry</label>
              <input
                type="date"
                {...register('insuranceExpiry')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Registration expiry</label>
              <input
                type="date"
                {...register('registrationExpiry')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Inspection expiry</label>
              <input
                type="date"
                {...register('inspectionExpiry')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Next service date</label>
              <input
                type="date"
                {...register('nextServiceDate')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Next service mileage</label>
              <input
                type="number"
                min={0}
                {...register('nextServiceMileage')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
        </fieldset>

        <div className="border-t border-slate-100 pt-4">
          <label className="mb-1.5 block text-xs font-medium text-slate-700">
            Primary photo URL or upload (optional)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={500}
              {...register('initialImageUrl')}
              placeholder="https://..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
            <FileUploader
              kind="image"
              label="Upload photo"
              onUploaded={(url) => setValue('initialImageUrl', url, { shouldDirty: true })}
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => navigate(ROUTES.CARS_MANAGE)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {isSubmitting ? 'Registering...' : 'Register car'}
          </button>
        </div>
      </form>
    </div>
  );
}
