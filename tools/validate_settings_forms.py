"""U1 form/transition acceptance; reuses the isolated synthetic pipeline fixture."""
from validate_ui_health import main

if __name__ == '__main__':
    main(browser_script='tools/validate_settings_forms_browser.cjs', stage='U1', start_backup=True)
