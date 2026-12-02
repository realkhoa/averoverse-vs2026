/**
 * @file bistro-3d/src/assets/dishGroups.ts
 * @brief Maps all 31 RESTAURANT_DISHES to 10 reusable 3D dish mesh archetypes with per-dish accent colors.
 */

export type DishArchetypeId =
  | 'dish_soup_bowl'
  | 'dish_rice_grill'
  | 'dish_seafood'
  | 'dish_pasta'
  | 'dish_platter'
  | 'dish_bakery_pizza'
  | 'dish_salad'
  | 'dish_tea_juice'
  | 'dish_smoothie_boba'
  | 'dish_wine_dessert';

export interface DishVisualSpec {
  archetype: DishArchetypeId;
  primaryColor: string;
  accentColor: string;
}

export const DISH_VISUAL_MAP: Record<string, DishVisualSpec> = {
  // 1. Soup Bowls
  pho_bo: { archetype: 'dish_soup_bowl', primaryColor: '#f5e1b9', accentColor: '#22c55e' },
  pho_bo_dac_biet: { archetype: 'dish_soup_bowl', primaryColor: '#d97706', accentColor: '#16a34a' },
  bun_rieu_cua: { archetype: 'dish_soup_bowl', primaryColor: '#ef4444', accentColor: '#4ade80' },
  canh_chua_ca_loc: { archetype: 'dish_soup_bowl', primaryColor: '#f97316', accentColor: '#15803d' },
  chao_ga_hat_sen: { archetype: 'dish_soup_bowl', primaryColor: '#fef3c7', accentColor: '#84cc16' },
  sup_bi_do: { archetype: 'dish_soup_bowl', primaryColor: '#fb923c', accentColor: '#22c55e' },

  // 2. Rice & Grill Plates
  com_tam_suon: { archetype: 'dish_rice_grill', primaryColor: '#f8fafc', accentColor: '#b45309' },
  vit_quay_tieu: { archetype: 'dish_rice_grill', primaryColor: '#9a3412', accentColor: '#16a34a' },
  steak_rosemary: { archetype: 'dish_rice_grill', primaryColor: '#7f1d1d', accentColor: '#4d7c0f' },

  // 3. Seafood Plates
  lobster_thermidor: { archetype: 'dish_seafood', primaryColor: '#ea580c', accentColor: '#facc15' },
  ca_dieu_hong_hap: { archetype: 'dish_seafood', primaryColor: '#fda4af', accentColor: '#22c55e' },
  oc_hap_sa: { archetype: 'dish_seafood', primaryColor: '#475569', accentColor: '#ef4444' },

  // 4. Pasta & Mac
  pasta_truffle: { archetype: 'dish_pasta', primaryColor: '#fde047', accentColor: '#15803d' },
  mac_and_cheese: { archetype: 'dish_pasta', primaryColor: '#f59e0b', accentColor: '#65a30d' },

  // 5. Sushi & Cheese Platters
  sushi_salmon: { archetype: 'dish_platter', primaryColor: '#fb7185', accentColor: '#f8fafc' },
  khay_pho_mai_ruou_vang: { archetype: 'dish_platter', primaryColor: '#eab308', accentColor: '#7e22ce' },

  // 6. Bakery & Pizza
  pizza_bo_pho_mai: { archetype: 'dish_bakery_pizza', primaryColor: '#facc15', accentColor: '#dc2626' },
  banh_mi_bo_toi_pho_mai: { archetype: 'dish_bakery_pizza', primaryColor: '#d97706', accentColor: '#fde68a' },
  banh_mat_ong_bo: { archetype: 'dish_bakery_pizza', primaryColor: '#f59e0b', accentColor: '#fef9c3' },

  // 7. Salad Bowl
  salad_cai_xoong: { archetype: 'dish_salad', primaryColor: '#22c55e', accentColor: '#be123c' },

  // 8. Tea & Juice Glasses
  tra_dao_cam_sa: { archetype: 'dish_tea_juice', primaryColor: '#fb923c', accentColor: '#fde047' },
  nuoc_rau_ma: { archetype: 'dish_tea_juice', primaryColor: '#4ade80', accentColor: '#dcfce7' },
  nuoc_ep_dua_hau: { archetype: 'dish_tea_juice', primaryColor: '#f43f5e', accentColor: '#16a34a' },
  tra_hoa_nhai_mat_ong: { archetype: 'dish_tea_juice', primaryColor: '#fbbf24', accentColor: '#fef3c7' },
  tra_hoa_qua_mat_ong: { archetype: 'dish_tea_juice', primaryColor: '#f97316', accentColor: '#facc15' },

  // 9. Smoothies & Milk Tea
  sinh_to_dau: { archetype: 'dish_smoothie_boba', primaryColor: '#fb7185', accentColor: '#facc15' },
  sua_tuoi_kem_trung: { archetype: 'dish_smoothie_boba', primaryColor: '#fef3c7', accentColor: '#78350f' },
  tra_sua_kem_cheese: { archetype: 'dish_smoothie_boba', primaryColor: '#fed7aa', accentColor: '#facc15' },

  // 10. Wine & Ice Cream Desserts
  ruou_vang_bordeaux: { archetype: 'dish_wine_dessert', primaryColor: '#7f1d1d', accentColor: '#e2e8f0' },
  kem_sau_rieng: { archetype: 'dish_wine_dessert', primaryColor: '#fde047', accentColor: '#fef9c3' },
  kem_phong_lan: { archetype: 'dish_wine_dessert', primaryColor: '#e879f9', accentColor: '#fef08a' },
};

export function getDishVisualSpec(dishId: string): DishVisualSpec {
  return (
    DISH_VISUAL_MAP[dishId] ?? {
      archetype: 'dish_rice_grill',
      primaryColor: '#fbbf24',
      accentColor: '#22c55e',
    }
  );
}
