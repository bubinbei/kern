"""U4: real isolated writers and read-only inventory; no COM/working profiles."""
from validate_ui_health import main
if __name__=='__main__':
    main(browser_script='tools/validate_file_inventory_browser.cjs',stage='U4',start_backup=True)
